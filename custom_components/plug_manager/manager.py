"""Core of Plug Manager: settings store, plug discovery, timer and protection."""

from __future__ import annotations

import asyncio
from collections import defaultdict, deque
from copy import deepcopy
from datetime import date, datetime, time, timedelta
import json
import logging
from pathlib import Path
import re
from typing import Any, Callable
from zoneinfo import ZoneInfo

import astral
import astral.sun

from homeassistant.const import EVENT_HOMEASSISTANT_STOP
from homeassistant.core import CALLBACK_TYPE, Context, Event, HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import (
    area_registry as ar,
    device_registry as dr,
    entity_registry as er,
    floor_registry as fr,
)
from homeassistant.helpers.event import (
    async_call_later,
    async_track_point_in_utc_time,
    async_track_state_change_event,
    async_track_time_change,
)
from homeassistant.helpers.start import async_at_started
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from . import logic
from .const import (
    GUARD_CHECK_DELAY,
    GUARD_MAX_RESTORES,
    GUARD_RETRY_DELAYS,
    GUARD_WINDOW,
    STORAGE_KEY,
    STORAGE_VERSION,
    VERSION,
)

_LOGGER = logging.getLogger(__name__)

AVAILABLE_STATES = ("on", "off")
# How often the "last seen" timestamp is written while nothing else changes.
LAST_SEEN_INTERVAL = timedelta(minutes=5)

GUARD_TEXT_EN = "“{name}” was switched off although it is protected. Plug Manager switched it back on."
GUARD_FAILED_EN = "“{name}” is protected but is switched off and could not be kept on. Please check it."
TRANSLATIONS_DIR = Path(__file__).parent / "translations"


def _load_guard_text(language: str, key: str = "guard_notice") -> str:
    """Read the notification text of one language from translations/<language>.json."""
    for code in (language, "en"):
        try:
            with (TRANSLATIONS_DIR / f"{code}.json").open(encoding="utf-8") as file:
                text = json.load(file).get("common", {}).get(key)
        except (OSError, ValueError):
            continue
        if isinstance(text, str) and text:
            return text
    return GUARD_FAILED_EN if key == "guard_failed" else GUARD_TEXT_EN

# The largest clock change that counts as summer / winter time.
MAX_CLOCK_SHIFT = timedelta(hours=2)


def _default_conf() -> dict[str, Any]:
    return {
        "known": False,
        "visible": False,
        "locked": False,
        "guard": False,
        "guard_seq": 0,  # number of the last protection change taken from a card
        "schedule": logic.default_schedule(),
        "countdown": logic.default_countdown(),
    }


def _hints(entry: er.RegistryEntry) -> str:
    return " ".join(str(part) for part in (entry.translation_key, entry.unique_id) if part)


def _device_class(entry: er.RegistryEntry) -> str | None:
    return entry.device_class or entry.original_device_class


def _is_candidate(entry: er.RegistryEntry) -> bool:
    # Hidden entities are included and flagged: a card only shows them when picked explicitly.
    return logic.is_candidate(
        entry.domain,
        entry.platform,
        entry.entity_category is not None,
        _device_class(entry),
        _hints(entry),
    )


class PlugManager:
    """Keeps the per-plug settings and runs timers and protection."""

    def __init__(self, hass: HomeAssistant) -> None:
        self.hass = hass
        self._store: Store[dict[str, Any]] = Store(hass, STORAGE_VERSION, STORAGE_KEY)
        self._conf: dict[str, dict[str, Any]] = {}
        # Which card shows, locks or protects which plug: {card_id: {plug_id: "shown" | "locked" | "guard"}}.
        self._claims: dict[str, dict[str, str]] = {}
        # What the saved dashboards say, per card; None until they have been read.
        self._dashboard_claims: dict[str, dict[str, str]] | None = None
        self._reconcile_unsub: CALLBACK_TYPE | None = None
        self._listeners: set[Callable[[], None]] = set()
        self._unsubs: list[CALLBACK_TYPE] = []
        self._guard_unsub: CALLBACK_TYPE | None = None
        self._notify_unsub: CALLBACK_TYPE | None = None
        self._own_contexts: deque[str] = deque(maxlen=200)
        # Timer actions that could not be carried out yet (plug unreachable,
        # Home Assistant offline). Applied as soon as the plug is reachable.
        self._pending: dict[str, str] = {}
        self._last_seen: datetime | None = None
        self._last_seen_saved: datetime | None = None
        self._watch_unsub: CALLBACK_TYPE | None = None
        self._restoring: set[str] = set()
        self._restores: dict[str, deque[float]] = defaultdict(deque)
        self._stopped = False
        # All plugs by id; None until scanned and after every registry change.
        self._scan_cache: dict[str, dict[str, Any]] | None = None
        # Local wall time of the newest minute the timer has handled.
        self._last_wall: datetime | None = None
        self._sun_cache: dict[tuple[Any, ...], time | None] = {}
        # Running countdown timers: {plug_id: unsubscribe of the end-of-countdown callback}.
        self._countdown_unsubs: dict[str, CALLBACK_TYPE] = {}

    # ------------------------------------------------------------------
    # Lifecycle and storage
    # ------------------------------------------------------------------

    async def async_load(self) -> None:
        """Load the stored settings."""
        data = await self._store.async_load() or {}
        if isinstance(data.get("last_seen"), str):
            self._last_seen = dt_util.parse_datetime(data["last_seen"])
        for plug_id, action in (data.get("pending") or {}).items():
            if action in AVAILABLE_STATES:
                self._pending[plug_id] = action
        for card_id, claims in (data.get("claims") or {}).items():
            if isinstance(claims, dict):
                self._claims[card_id] = {
                    # Protection belongs to the plug now; old "guard" claims were locks too.
                    plug_id: "locked" if kind == "guard" else kind
                    for plug_id, kind in claims.items()
                    if kind in ("shown", "locked", "guard")
                }
        for plug_id, stored in (data.get("plugs") or {}).items():
            conf = _default_conf()
            conf.update({k: v for k, v in stored.items() if k in conf})
            conf["countdown"] = logic.clean_countdown(conf["countdown"])
            try:
                conf["schedule"] = logic.validate_schedule(conf["schedule"])
            except ValueError:
                _LOGGER.warning("Ignoring invalid stored schedule for %s", plug_id)
                conf["schedule"] = logic.default_schedule()
            self._conf[plug_id] = conf
            if conf["guard"]:
                self._async_stop_timers(plug_id, conf)

    @callback
    def async_start(self) -> None:
        """Start the timer, the protection and the registry listeners."""
        self._unsubs.append(async_track_time_change(self.hass, self._async_tick, second=0))
        self._unsubs.append(
            self.hass.bus.async_listen(
                er.EVENT_ENTITY_REGISTRY_UPDATED, self._async_registry_updated
            )
        )
        for event_type in (
            dr.EVENT_DEVICE_REGISTRY_UPDATED,
            ar.EVENT_AREA_REGISTRY_UPDATED,
            fr.EVENT_FLOOR_REGISTRY_UPDATED,
        ):
            self._unsubs.append(
                self.hass.bus.async_listen(event_type, self._async_registry_updated)
            )
        self._unsubs.append(
            self.hass.bus.async_listen(EVENT_HOMEASSISTANT_STOP, self._async_hass_stop)
        )
        for event_type in ("lovelace_updated", "panels_updated"):
            self._unsubs.append(
                self.hass.bus.async_listen(event_type, self._async_dashboards_changed)
            )
        self._unsubs.append(async_at_started(self.hass, self._async_started))
        self._async_update_guard()

    async def async_stop(self) -> None:
        """Stop everything and write pending changes."""
        self._stopped = True
        for unsub in self._unsubs:
            unsub()
        self._unsubs.clear()
        for unsub in self._countdown_unsubs.values():
            unsub()
        self._countdown_unsubs.clear()
        for attr in ("_guard_unsub", "_notify_unsub", "_watch_unsub", "_reconcile_unsub"):
            if unsub := getattr(self, attr):
                unsub()
                setattr(self, attr, None)
        self._last_seen = dt_util.now()
        await self._store.async_save(self._data_to_save())

    @callback
    def _async_hass_stop(self, _event: Event) -> None:
        """Remember when Home Assistant went down; the store writes it on shutdown."""
        self._last_seen = dt_util.now()
        self._async_save()

    @callback
    def _async_started(self, _hass: HomeAssistant) -> None:
        """Catch up timer actions that were due while Home Assistant was offline."""
        now = dt_util.now()
        if self._last_seen is not None:
            since = dt_util.as_local(self._last_seen).replace(tzinfo=None)
            local_now = now.replace(tzinfo=None)
            for plug_id, conf in self._conf.items():
                if action := logic.missed_action(conf["schedule"], since, local_now, self._sun):
                    _LOGGER.info("Timer action %s for %s was missed and will be caught up", action, plug_id)
                    self._pending[plug_id] = action
        self._last_seen = now
        self._last_seen_saved = now
        for plug_id, conf in list(self._conf.items()):
            if conf["countdown"]["end"]:
                self._async_schedule_countdown(plug_id)
        self._async_save()
        self._async_update_watch()
        self._async_apply_pending()
        for plug_id, conf in self._conf.items():
            if conf["guard"]:
                self._async_protect_if_off(plug_id)
        self._async_dashboards_changed()

    def _data_to_save(self) -> dict[str, Any]:
        return {
            "plugs": deepcopy(self._conf),
            "pending": dict(self._pending),
            "claims": deepcopy(self._claims),
            "last_seen": self._last_seen.isoformat() if self._last_seen else None,
        }

    @callback
    def _async_save(self) -> None:
        self._store.async_delay_save(self._data_to_save, 1)

    # ------------------------------------------------------------------
    # Change notifications for the card
    # ------------------------------------------------------------------

    @callback
    def async_add_listener(self, listener: Callable[[], None]) -> CALLBACK_TYPE:
        """Call ``listener`` whenever the plug list may have changed."""
        self._listeners.add(listener)

        @callback
        def remove() -> None:
            self._listeners.discard(listener)

        return remove

    @callback
    def _async_notify(self) -> None:
        if self._notify_unsub is not None:
            return

        @callback
        def fire(_now: datetime) -> None:
            self._notify_unsub = None
            for listener in list(self._listeners):
                listener()

        self._notify_unsub = async_call_later(self.hass, 0.5, fire)

    @callback
    def _async_registry_updated(self, _event: Event) -> None:
        self._scan_cache = None
        self._async_update_guard()
        self._async_notify()
        if self._dashboard_claims is not None:  # a plug may have moved to another room
            self._async_dashboards_changed()

    # ------------------------------------------------------------------
    # Cards on the saved dashboards
    # ------------------------------------------------------------------

    @callback
    def _async_dashboards_changed(self, _event: Event | None = None) -> None:
        """Read the dashboards again shortly (several changes are handled together)."""
        if self._reconcile_unsub is not None:
            self._reconcile_unsub()

        @callback
        def fire(_now: datetime) -> None:
            self._reconcile_unsub = None
            self.hass.async_create_task(self._async_reconcile())

        self._reconcile_unsub = async_call_later(self.hass, 1, fire)

    async def _async_dashboard_cards(self) -> list[dict] | None:
        """All Plug Manager cards of all dashboards, or None if anything could not be read."""
        data = self.hass.data.get("lovelace")
        dashboards = getattr(data, "dashboards", None)
        if dashboards is None and isinstance(data, dict):
            dashboards = data.get("dashboards")
        if not dashboards or self.hass.config.recovery_mode:
            return None
        cards: list[dict] = []
        for url_path, dashboard in list(dashboards.items()):
            try:
                cards += logic.find_cards(await dashboard.async_load(False))
            except Exception as err:  # noqa: BLE001 - when in doubt nothing is removed
                # A storage dashboard without a saved config is auto-generated: no cards of ours.
                if type(err).__name__ == "ConfigNotFound" and getattr(dashboard, "mode", None) != "yaml":
                    continue
                _LOGGER.warning("Could not read dashboard %s, cards are not cleaned up: %s", url_path, err)
                return None
        return cards

    async def _async_reconcile(self) -> None:
        """Bring locks, protection and timers in line with the cards that really exist."""
        if (cards := await self._async_dashboard_cards()) is None:
            self._dashboard_claims = None
            return
        plugs = []
        for item in self._async_plugs().values():
            entry, device = item["entry"], item["device"]
            area_id = entry.area_id or (device.area_id if device else None)
            area = ar.async_get(self.hass).async_get_area(area_id) if area_id else None
            plugs.append(
                {
                    "id": entry.id,
                    "entity_id": entry.entity_id,
                    "area_id": area_id,
                    "area": area.name if area else None,
                    "hidden": entry.hidden_by is not None,
                }
            )
        found: dict[str, dict[str, str]] = {}
        for card in cards:
            # Copies of a card share its id: their claims are added up.
            card_id = str(card.get("card_id") or "_no_id")
            found[card_id] = logic.merge_claims(found.get(card_id, {}), logic.card_claims(card, plugs))
        self._dashboard_claims = found
        self._async_replace_claims({card_id: found.get(card_id, {}) for card_id in set(self._claims) | set(found)})
        for claims in found.values():
            for plug_id in claims:
                conf = self._conf.setdefault(plug_id, _default_conf())
                conf["known"] = conf["visible"] = True
        for card in cards:
            claims = found[str(card.get("card_id") or "_no_id")]
            ids = {plug["entity_id"]: plug["id"] for plug in plugs if plug["id"] in claims}
            for entity_id, (on, seq) in logic.guard_changes(card).items():
                if entity_id in ids:
                    self.async_apply_guard(ids[entity_id], on, seq)
        self._async_save()
        self._async_update_guard()
        self._async_notify()

    # ------------------------------------------------------------------
    # Discovery
    # ------------------------------------------------------------------

    @callback
    def _async_scan(self) -> list[dict[str, Any]]:
        """Find all plug-like switches together with their related entities."""
        ent_reg = er.async_get(self.hass)
        dev_reg = dr.async_get(self.hass)
        by_device: dict[str, list[er.RegistryEntry]] = defaultdict(list)
        for entry in ent_reg.entities.values():
            if entry.device_id and entry.disabled_by is None:
                by_device[entry.device_id].append(entry)

        found: list[dict[str, Any]] = []
        for device_id, entries in by_device.items():
            candidates = [entry for entry in entries if _is_candidate(entry)]
            if not candidates:
                continue
            candidate_ids = {entry.id for entry in candidates}
            others: dict[str, tuple[str, er.RegistryEntry]] = {}
            for entry in entries:
                if entry.id in candidate_ids:
                    continue
                kind = logic.classify(entry.domain, _device_class(entry), _hints(entry))
                if kind:
                    others[entry.id] = (kind, entry)
            has_metering = any(kind in logic.METERING_KINDS for kind, _ in others.values())
            visible_count = sum(1 for entry in candidates if entry.hidden_by is None)
            switches = [
                entry
                for entry in candidates
                if logic.keep_candidate(
                    entry.platform,
                    _device_class(entry),
                    entry.original_name is not None,
                    len(candidates) if entry.hidden_by else visible_count,
                    has_metering,
                )
            ]
            if not switches:
                continue
            # Hidden switches must not take sensors away from the visible ones.
            visible = [entry for entry in switches if entry.hidden_by is None]
            other_uids = {key: value[1].unique_id for key, value in others.items()}
            assignment = logic.assign_related(
                {entry.id: entry.unique_id for entry in switches}, other_uids
            )
            if visible:
                assignment.update(
                    logic.assign_related(
                        {entry.id: entry.unique_id for entry in visible}, other_uids
                    )
                )
            device = dev_reg.async_get(device_id)
            for switch in switches:
                related: dict[str, str] = {}
                priority: dict[str, int] = {}
                for other_id in assignment.get(switch.id, []):
                    kind, other = others[other_id]
                    score = logic.related_priority(kind, _hints(other))
                    if kind not in related or score > priority[kind]:
                        related[kind] = other.entity_id
                        priority[kind] = score
                found.append(
                    {
                        "entry": switch,
                        "device": device,
                        "related": related,
                        "single": len(switches if switch.hidden_by else visible) == 1,
                    }
                )
        return found

    @callback
    def _async_find(self, plug_id: str) -> dict[str, Any] | None:
        return self._async_plugs().get(plug_id)

    @callback
    def _async_plugs(self) -> dict[str, dict[str, Any]]:
        """Return all plugs by id, scanning only after a registry change."""
        if self._scan_cache is None:
            self._scan_cache = {item["entry"].id: item for item in self._async_scan()}
        return self._scan_cache

    def _display_name(self, entry: er.RegistryEntry, device: dr.DeviceEntry | None) -> str:
        if entry.name:
            return entry.name
        device_name = (device.name_by_user or device.name) if device else None
        if entry.original_name is None and device_name:
            return device_name
        state = self.hass.states.get(entry.entity_id)
        if state is not None and state.attributes.get("friendly_name"):
            return str(state.attributes["friendly_name"])
        if device_name and entry.original_name:
            return f"{device_name} {entry.original_name}"
        return entry.original_name or entry.entity_id

    def _describe(self, item: dict[str, Any], now: datetime) -> dict[str, Any]:
        entry: er.RegistryEntry = item["entry"]
        device: dr.DeviceEntry | None = item["device"]
        conf = self._conf.get(entry.id) or _default_conf()
        area_id = entry.area_id or (device.area_id if device else None)
        area_name = None
        if area_id and (area := ar.async_get(self.hass).async_get_area(area_id)):
            area_name = area.name
        restore_options: dict[str, str] = {}
        if restore_id := item["related"].get("restore"):
            if state := self.hass.states.get(restore_id):
                restore_options = logic.map_restore_options(state.attributes.get("options") or [])
        return {
            "id": entry.id,
            "entity_id": entry.entity_id,
            "name": self._display_name(entry, device),
            "platform": entry.platform,
            "manufacturer": device.manufacturer if device else None,
            "model": device.model if device else None,
            "area": area_name,
            "area_id": area_id,
            "shared_device": not item["single"],
            "known": conf["known"],
            "is_new": not conf["known"],
            "visible": conf["visible"],
            "hidden": entry.hidden_by is not None,
            "locked": conf["locked"],
            "guard": conf["guard"],
            "guard_seq": conf["guard_seq"],
            "related": item["related"],
            "restore_options": restore_options,
            "schedule": conf["schedule"],
            "countdown": {
                key: conf["countdown"][key] for key in ("minutes", "end", "action", "due")
            },
            "next": logic.next_action(conf["schedule"], now, self._sun),
            "pending": self._pending.get(entry.id),
        }

    @callback
    def async_list(self, is_admin: bool) -> dict[str, Any]:
        """Return the plugs for the card. Users without admin rights only get shared plugs."""
        now = dt_util.now().replace(tzinfo=None)
        plugs = [self._describe(item, now) for item in self._async_plugs().values()]
        if not is_admin:
            plugs = [plug for plug in plugs if plug["known"] and plug["visible"]]
        plugs.sort(key=lambda plug: plug["name"].casefold())
        areas = sorted(
            (
                {"id": area.id, "name": area.name, "floor_id": area.floor_id}
                for area in ar.async_get(self.hass).async_list_areas()
            ),
            key=lambda area: area["name"].casefold(),
        )
        floors = sorted(
            (
                {"id": floor.floor_id, "name": floor.name, "level": floor.level}
                for floor in fr.async_get(self.hass).async_list_floors()
            ),
            key=lambda floor: (
                floor["level"] if floor["level"] is not None else 999,
                floor["name"].casefold(),
            ),
        )
        return {
            "is_admin": is_admin,
            "version": VERSION,
            "plugs": plugs,
            "areas": areas,
            "floors": floors,
            "sun": self._sun_today(),
        }

    # ------------------------------------------------------------------
    # Permissions
    # ------------------------------------------------------------------

    @callback
    def is_plug(self, plug_id: str) -> bool:
        """Return True if the id belongs to a plug that Plug Manager can see."""
        entry = er.async_get(self.hass).async_get(plug_id)
        if entry is None or entry.disabled_by is not None or not _is_candidate(entry):
            return False
        return self._async_find(plug_id) is not None

    @callback
    def can_control(self, plug_id: str, is_admin: bool) -> bool:
        """Users without admin rights may only use shared plugs that are not locked."""
        if is_admin:
            return True
        conf = self._conf.get(plug_id)
        return bool(conf and conf["known"] and conf["visible"] and not conf["locked"])

    # ------------------------------------------------------------------
    # Changes
    # ------------------------------------------------------------------

    @callback
    def async_configure(self, plug_id: str, changes: dict[str, bool]) -> None:
        """Change visible/locked/guard/known (admins only, checked by the caller)."""
        conf = self._conf.setdefault(plug_id, _default_conf())
        for key in ("visible", "locked", "guard", "known"):
            if key in changes:
                conf[key] = bool(changes[key])
        conf["known"] = True if "known" not in changes else conf["known"]
        if not conf["locked"]:
            conf["guard"] = False
        if conf["guard"]:
            self._async_stop_timers(plug_id, conf)
        self._async_save()
        self._async_update_guard()
        self._async_notify()

    @callback
    def async_set_claims(
        self, card_id: str, claims: dict[str, str], guard: dict[str, tuple[bool, int]] | None = None
    ) -> None:
        """Remember which plugs a card shows, locks or protects (admins only, checked by the caller).

        A plug stays locked/protected as long as at least one card asks for it. Once the last
        card drops the plug, it is released (see _async_release).
        """
        if self._dashboard_claims is not None and card_id in self._dashboard_claims:
            # The saved dashboards know better than one open copy of the card.
            self._async_dashboards_changed()
            return
        self._async_replace_claims({card_id: claims})
        for plug_id, (on, seq) in (guard or {}).items():
            if plug_id in claims:
                self.async_apply_guard(plug_id, on, seq)

    @callback
    def async_apply_guard(self, plug_id: str, on: bool, seq: int) -> None:
        """Protection belongs to the plug, so the newest change made on any card wins."""
        conf = self._conf.setdefault(plug_id, _default_conf())
        if seq <= conf["guard_seq"]:
            return
        conf["guard_seq"] = seq
        conf["guard"] = on
        self._async_update_lock(plug_id, conf)
        if on:
            self._async_stop_timers(plug_id, conf)
        self._async_save()
        self._async_update_guard()
        self._async_notify()
        if on:
            self._async_protect_if_off(plug_id)

    @callback
    def _async_update_lock(self, plug_id: str, conf: dict[str, Any]) -> None:
        """A plug is locked while it is protected or at least one card locks it."""
        conf["locked"] = conf["guard"] or any(
            claims.get(plug_id) == "locked" for claims in self._claims.values()
        )

    @callback
    def _async_stop_timers(self, plug_id: str, conf: dict[str, Any]) -> None:
        """Switch the timer off (it is kept) and cancel the countdown."""
        self._async_cancel_countdown(plug_id)
        conf["schedule"] = {**conf["schedule"], "enabled": False}
        if self._pending.pop(plug_id, None) is not None:
            self._async_update_watch()

    @callback
    def _async_replace_claims(self, updates: dict[str, dict[str, str]]) -> None:
        """Set the claims of several cards at once, so a plug moved between cards stays."""
        ent_reg = er.async_get(self.hass)
        affected: set[str] = set()
        for card_id, wanted in updates.items():
            previous = self._claims.get(card_id, {})
            # A disabled entity is missing from the list but was not removed by anybody.
            claims = dict(wanted)
            for plug_id, kind in previous.items():
                entry = ent_reg.async_get(plug_id)
                if plug_id not in claims and entry is not None and entry.disabled_by is not None:
                    claims[plug_id] = kind
            if previous == claims:
                continue
            affected |= set(previous) | set(claims)
            if claims:
                self._claims[card_id] = claims
            else:
                self._claims.pop(card_id, None)
        if not affected:
            return
        for plug_id in affected:
            kinds = {card_claims.get(plug_id) for card_claims in self._claims.values()} - {None}
            conf = self._conf.setdefault(plug_id, _default_conf())
            if not kinds:
                conf["guard"] = False
                self._async_release(plug_id, conf)
            self._async_update_lock(plug_id, conf)
        self._async_save()
        self._async_update_guard()
        self._async_notify()

    @callback
    def _async_release(self, plug_id: str, conf: dict[str, Any]) -> None:
        """The last card dropped a plug: stop sharing it and stop its timers.

        The timer is switched off but kept, so adding the plug again brings it back.
        """
        conf["visible"] = False
        self._async_stop_timers(plug_id, conf)

    @callback
    def async_set_schedule(self, plug_id: str, schedule: Any) -> None:
        """Store a new schedule. Raises ValueError for invalid input."""
        validated = logic.validate_schedule(schedule)
        conf = self._conf.setdefault(plug_id, _default_conf())
        if conf["guard"]:
            validated["enabled"] = False
        conf["schedule"] = validated
        # A new timer replaces whatever was still waiting to be caught up.
        if self._pending.pop(plug_id, None) is not None:
            self._async_update_watch()
        self._async_save()
        self._async_notify()

    @callback
    def async_set_countdown(self, plug_id: str, minutes: Any, enabled: bool | None) -> None:
        """Remember the duration and start (True) or stop (False) the countdown of a plug.

        When it runs out the plug is switched the other way: a plug that is on at the start is
        switched off, one that is off is switched on. Raises ValueError for a bad duration.
        """
        minutes = logic.validate_countdown_minutes(minutes)
        entry = er.async_get(self.hass).async_get(plug_id)
        if entry is None:
            raise HomeAssistantError("plug_not_found")
        conf = self._conf.setdefault(plug_id, _default_conf())
        countdown = conf["countdown"]
        if enabled:
            if conf["guard"]:
                raise HomeAssistantError("plug_protected")
            state = self.hass.states.get(entry.entity_id)
            if state is None or state.state not in AVAILABLE_STATES:
                raise HomeAssistantError("plug_unavailable")
            countdown.update(
                minutes=minutes,
                end=(dt_util.utcnow() + timedelta(minutes=minutes)).isoformat(),
                action="off" if state.state == "on" else "on",
                due=False,
            )
            self._async_schedule_countdown(plug_id)
        else:
            countdown["minutes"] = minutes
            if enabled is False:
                self._async_cancel_countdown(plug_id)
        self._async_save()
        self._async_notify()

    @callback
    def _async_cancel_countdown(self, plug_id: str) -> None:
        """Forget a running countdown (and a catch-up that was waiting for it)."""
        if unsub := self._countdown_unsubs.pop(plug_id, None):
            unsub()
        conf = self._conf.get(plug_id)
        if conf is None:
            return
        countdown = conf["countdown"]
        if countdown["due"] and self._pending.pop(plug_id, None) is not None:
            self._async_update_watch()
        countdown.update(end=None, action=None, due=False)

    @callback
    def _async_schedule_countdown(self, plug_id: str) -> None:
        """(Re)arm the callback that fires when the countdown of a plug ends."""
        if unsub := self._countdown_unsubs.pop(plug_id, None):
            unsub()
        countdown = self._conf[plug_id]["countdown"]
        if not countdown["end"] or countdown["due"]:
            return
        end = datetime.fromisoformat(countdown["end"])
        if end <= dt_util.utcnow():
            self._async_countdown_due(plug_id)
            return
        @callback
        def _countdown_finished(_now: datetime) -> None:
            self._async_countdown_due(plug_id)

        self._countdown_unsubs[plug_id] = async_track_point_in_utc_time(
            self.hass, _countdown_finished, end
        )

    @callback
    def _async_countdown_due(self, plug_id: str) -> None:
        """The countdown ran out: switch the plug, or catch up once it is reachable again."""
        if unsub := self._countdown_unsubs.pop(plug_id, None):
            unsub()
        conf = self._conf.get(plug_id)
        entry = er.async_get(self.hass).async_get(plug_id)
        if conf is None or not conf["countdown"]["end"]:
            return
        countdown = conf["countdown"]
        action = countdown["action"]
        if entry is None or entry.disabled_by is not None:
            countdown.update(end=None, action=None, due=False)
        else:
            state = self.hass.states.get(entry.entity_id)
            if state is None or state.state not in AVAILABLE_STATES:
                _LOGGER.info("%s is unreachable, countdown action %s will be caught up", entry.entity_id, action)
                countdown["due"] = True
                self._pending[plug_id] = action
                self._async_update_watch()
            else:
                countdown.update(end=None, action=None, due=False)
                context = Context()
                self._own_contexts.append(context.id)
                self.hass.async_create_task(self._async_call_switch(entry.entity_id, action == "on", context))
        self._async_save()
        self._async_notify()

    async def async_switch(self, plug_id: str, turn_on: bool, context: Context) -> None:
        """Switch a plug on or off."""
        entry = er.async_get(self.hass).async_get(plug_id)
        if entry is None:
            raise HomeAssistantError("plug_not_found")
        await self._async_call_switch(entry.entity_id, turn_on, context, raise_errors=True)

    async def async_set_option(
        self, plug_id: str, option: str, value: Any, context: Context
    ) -> None:
        """Set the power-on behaviour or the LED of a plug."""
        item = self._async_find(plug_id)
        if item is None:
            raise HomeAssistantError("plug_not_found")
        related = item["related"]
        if option == "restore":
            entity_id = related.get("restore")
            state = self.hass.states.get(entity_id) if entity_id else None
            if state is None:
                raise HomeAssistantError("no_power_on_setting")
            mapping = logic.map_restore_options(state.attributes.get("options") or [])
            if value not in mapping:
                raise ValueError(f"unsupported value: {value}")
            await self.hass.services.async_call(
                "select",
                "select_option",
                {"entity_id": entity_id, "option": mapping[value]},
                blocking=True,
                context=context,
            )
        elif option == "led":
            entity_id = related.get("led")
            if not entity_id:
                raise HomeAssistantError("no_led_setting")
            await self.hass.services.async_call(
                "switch",
                "turn_on" if value else "turn_off",
                {"entity_id": entity_id},
                blocking=True,
                context=context,
            )
        else:
            raise ValueError(f"unknown option: {option}")

    async def _async_call_switch(
        self, entity_id: str, turn_on: bool, context: Context, raise_errors: bool = False
    ) -> None:
        try:
            await self.hass.services.async_call(
                "switch",
                "turn_on" if turn_on else "turn_off",
                {"entity_id": entity_id},
                blocking=True,
                context=context,
            )
        except HomeAssistantError:
            if raise_errors:
                raise
            _LOGGER.exception("Could not switch %s", entity_id)

    # ------------------------------------------------------------------
    # Timer
    # ------------------------------------------------------------------

    def _sun(self, event: str, day: date) -> time | None:
        """Local time of sunrise/sunset on a day at the home location (None in polar day/night)."""
        key = (event, day, self.hass.config.latitude, self.hass.config.longitude, self.hass.config.time_zone)
        if key in self._sun_cache:
            return self._sun_cache[key]
        if len(self._sun_cache) > 4000:
            self._sun_cache.clear()
        result: time | None
        try:
            # Built from the HA config instead of the deprecated get_astral_location helper.
            # tzinfo: the sunset of this local day, also where it falls on the next UTC day.
            config = self.hass.config
            observer = astral.Observer(config.latitude, config.longitude, config.elevation)
            at = getattr(astral.sun, event)(observer, day, tzinfo=ZoneInfo(str(config.time_zone)))
        except ValueError:
            result = None
        else:
            at = dt_util.as_local(at)
            rounded = at + timedelta(seconds=30)
            result = time(rounded.hour, rounded.minute) if rounded.date() == at.date() else time(23, 59)
        self._sun_cache[key] = result
        return result

    def _sun_today(self) -> dict[str, str | None]:
        today = dt_util.now().date()
        times = {event: self._sun(event, today) for event in ("sunrise", "sunset")}
        return {event: value.strftime("%H:%M") if value else None for event, value in times.items()}

    @callback
    def _async_tick(self, now: datetime) -> None:
        local = dt_util.as_local(now)
        wall = local.replace(tzinfo=None, second=0, microsecond=0)
        previous = self._last_wall
        # Clocks went back (end of summer time): these minutes were handled already.
        repeated = previous is not None and timedelta() < previous - wall <= MAX_CLOCK_SHIFT
        if not repeated:
            self._last_wall = wall
        # After a jump forward the skipped minutes are included, otherwise it is just this one.
        if previous is None or not timedelta() < wall - previous <= MAX_CLOCK_SHIFT:
            previous = wall - timedelta(minutes=1)
        ent_reg = er.async_get(self.hass)
        fired = False
        pending_changed = False
        for plug_id, conf in list(self._conf.items()):
            countdown = conf["countdown"]
            if countdown["end"] and not countdown["due"] and datetime.fromisoformat(countdown["end"]) <= now:
                self._async_countdown_due(plug_id)  # safety net, the exact callback normally fires first
        for plug_id, conf in self._conf.items():
            actions = [] if repeated else logic.actions_between(conf["schedule"], previous, wall, self._sun)
            if not actions:
                continue
            entry = ent_reg.async_get(plug_id)
            if entry is None or entry.disabled_by is not None:
                continue
            action = actions[-1]
            state = self.hass.states.get(entry.entity_id)
            if state is None or state.state not in AVAILABLE_STATES:
                # Unreachable right now: switch as soon as the plug is back.
                _LOGGER.info("%s is unreachable, timer action %s will be caught up", entry.entity_id, action)
                self._pending[plug_id] = action
                pending_changed = True
                continue
            if self._pending.pop(plug_id, None) is not None:
                pending_changed = True
            context = Context()
            self._own_contexts.append(context.id)
            _LOGGER.debug("Timer: switching %s %s", entry.entity_id, action)
            self.hass.async_create_task(
                self._async_call_switch(entry.entity_id, action == "on", context)
            )
            fired = True
        self._last_seen = now
        if (
            fired
            or pending_changed
            or self._last_seen_saved is None
            or now - self._last_seen_saved >= LAST_SEEN_INTERVAL
        ):
            self._last_seen_saved = now
            self._async_save()
        if pending_changed:
            self._async_update_watch()
        if fired or pending_changed:
            self._async_notify()

    # ------------------------------------------------------------------
    # Catching up missed timer actions
    # ------------------------------------------------------------------

    @callback
    def _async_update_watch(self) -> None:
        """Watch the plugs that still have a missed timer action."""
        if self._watch_unsub:
            self._watch_unsub()
            self._watch_unsub = None
        ent_reg = er.async_get(self.hass)
        entity_ids = [entry.entity_id for plug_id in self._pending if (entry := ent_reg.async_get(plug_id))]
        if entity_ids:
            self._watch_unsub = async_track_state_change_event(
                self.hass, entity_ids, self._async_watch_event
            )

    @callback
    def _async_watch_event(self, event: Event) -> None:
        new = event.data.get("new_state")
        if new is None or new.state not in AVAILABLE_STATES:
            return
        entry = er.async_get(self.hass).async_get(new.entity_id)
        if entry is not None and entry.id in self._pending:
            self._async_apply_pending(entry.id)

    @callback
    def _async_apply_pending(self, only: str | None = None) -> None:
        """Carry out missed timer actions for plugs that are reachable again."""
        if not self._pending:
            return
        ent_reg = er.async_get(self.hass)
        changed = False
        for plug_id, action in list(self._pending.items()):
            if only is not None and plug_id != only:
                continue
            entry = ent_reg.async_get(plug_id)
            conf = self._conf.get(plug_id)
            if entry is None or conf is None or not (conf["schedule"].get("enabled") or conf["countdown"]["due"]):
                del self._pending[plug_id]
                changed = True
                continue
            state = self.hass.states.get(entry.entity_id)
            if state is None or state.state not in AVAILABLE_STATES:
                continue
            del self._pending[plug_id]
            changed = True
            if conf["countdown"]["due"]:
                conf["countdown"].update(end=None, action=None, due=False)
            if state.state == action:
                continue
            _LOGGER.info("Catching up missed timer action: switching %s %s", entry.entity_id, action)
            context = Context()
            self._own_contexts.append(context.id)
            self.hass.async_create_task(
                self._async_call_switch(entry.entity_id, action == "on", context)
            )
        if changed:
            self._async_save()
            self._async_update_watch()
            self._async_notify()

    # ------------------------------------------------------------------
    # Protection ("switch back on if it goes off")
    # ------------------------------------------------------------------

    @callback
    def _async_update_guard(self) -> None:
        if self._guard_unsub:
            self._guard_unsub()
            self._guard_unsub = None
        ent_reg = er.async_get(self.hass)
        entity_ids = []
        for plug_id, conf in self._conf.items():
            if conf["locked"] and conf["guard"]:
                entry = ent_reg.async_get(plug_id)
                if entry is not None:
                    entity_ids.append(entry.entity_id)
        if entity_ids:
            self._guard_unsub = async_track_state_change_event(
                self.hass, entity_ids, self._async_guard_event
            )

    @callback
    def _async_guard_event(self, event: Event) -> None:
        old = event.data.get("old_state")
        new = event.data.get("new_state")
        # Also after "unavailable": a plug may come back switched off after a power cut.
        if new is None or new.state != "off" or (old is not None and old.state == "off"):
            return
        self._async_protect(new.entity_id, new.name)

    @callback
    def _async_protect_if_off(self, plug_id: str) -> None:
        entry = er.async_get(self.hass).async_get(plug_id)
        if entry is None or entry.disabled_by is not None:
            return
        state = self.hass.states.get(entry.entity_id)
        if state is not None and state.state == "off":
            self._async_protect(entry.entity_id, state.name)

    @callback
    def _async_protect(self, entity_id: str, name: str) -> None:
        if entity_id in self._restoring:
            return
        self._restoring.add(entity_id)
        self.hass.async_create_background_task(
            self._async_restore(entity_id, name), f"plug_manager_protect_{entity_id}"
        )

    @callback
    def _is_guarded(self, entity_id: str) -> bool:
        ent_reg = er.async_get(self.hass)
        return not self._stopped and any(
            conf["guard"] and (entry := ent_reg.async_get(plug_id)) and entry.entity_id == entity_id
            for plug_id, conf in self._conf.items()
        )

    async def _async_restore(self, entity_id: str, name: str) -> None:
        """Switch a protected plug on again, trying several times."""
        try:
            now = dt_util.utcnow().timestamp()
            recent = self._restores[entity_id]
            while recent and now - recent[0] > GUARD_WINDOW:
                recent.popleft()
            if len(recent) >= GUARD_MAX_RESTORES:
                await self._async_guard_notice(entity_id, name, "guard_failed")
                return
            for delay in GUARD_RETRY_DELAYS:
                await asyncio.sleep(delay)
                state = self.hass.states.get(entity_id)
                # Unreachable: the state listener takes over when the plug is back.
                if not self._is_guarded(entity_id) or state is None or state.state != "off":
                    return
                _LOGGER.warning("Protected plug %s was switched off, switching it back on", entity_id)
                context = Context()
                self._own_contexts.append(context.id)
                await self._async_call_switch(entity_id, True, context)
                await asyncio.sleep(GUARD_CHECK_DELAY)
                state = self.hass.states.get(entity_id)
                if state is not None and state.state == "on":
                    recent.append(now)
                    await self._async_guard_notice(entity_id, name, "guard_notice")
                    return
            await self._async_guard_notice(entity_id, name, "guard_failed")
        finally:
            self._restoring.discard(entity_id)

    async def _async_guard_notice(self, entity_id: str, name: str, key: str) -> None:
        language = re.sub(r"[^a-z]", "", (self.hass.config.language or "en").split("-")[0].lower()) or "en"
        text = await self.hass.async_add_executor_job(_load_guard_text, language, key)
        await self.hass.services.async_call(
            "persistent_notification",
            "create",
            {
                "title": "Plug Manager",
                "message": text.format(name=name),
                "notification_id": f"plug_manager_guard_{entity_id}",
            },
        )
