"""Flow tests of the countdown timer in manager.py with Home Assistant replaced by stand-ins.

Run with:  python -m unittest discover -s tests -v
"""

from datetime import datetime, timedelta, timezone
import importlib.util
from pathlib import Path
import sys
import types
import unittest
from unittest.mock import MagicMock

PKG = Path(__file__).resolve().parents[1] / "custom_components" / "plug_manager"


class FakeError(Exception):
    """Stand-in for HomeAssistantError."""


def _load_manager(clock):
    """Import manager.py with fake homeassistant modules; clock is a dict with 'now'."""
    for name in ("astral", "astral.sun"):
        sys.modules[name] = MagicMock()
    ha = types.ModuleType("homeassistant")
    mods = {"homeassistant": ha}
    for name in (
        "homeassistant.const",
        "homeassistant.core",
        "homeassistant.exceptions",
        "homeassistant.helpers",
        "homeassistant.helpers.event",
        "homeassistant.helpers.start",
        "homeassistant.helpers.storage",
        "homeassistant.util",
    ):
        mods[name] = MagicMock()
    mods["homeassistant.core"].callback = lambda func: func
    mods["homeassistant.exceptions"].HomeAssistantError = FakeError
    dt_util = MagicMock()
    dt_util.utcnow = lambda: clock["now"]
    dt_util.now = lambda: clock["now"]
    dt_util.as_local = lambda value: value
    mods["homeassistant.util"].dt = dt_util
    sys.modules.update(mods)
    pkg = types.ModuleType("plug_manager")
    pkg.__path__ = [str(PKG)]
    sys.modules["plug_manager"] = pkg
    for sub in ("const", "logic", "manager"):
        spec = importlib.util.spec_from_file_location(f"plug_manager.{sub}", PKG / f"{sub}.py")
        module = importlib.util.module_from_spec(spec)
        sys.modules[f"plug_manager.{sub}"] = module
        spec.loader.exec_module(module)
    return sys.modules["plug_manager.manager"]


class CountdownFlowTest(unittest.TestCase):
    def setUp(self):
        self.clock = {"now": datetime(2026, 12, 22, 12, 0, tzinfo=timezone.utc)}
        self.module = _load_manager(self.clock)
        self.hass = MagicMock()
        self.states = {"switch.a": "on"}
        self.hass.states.get = lambda entity_id: (
            types.SimpleNamespace(state=self.states[entity_id]) if entity_id in self.states else None
        )
        self.entry = types.SimpleNamespace(id="a", entity_id="switch.a", disabled_by=None)
        self.module.er.async_get.return_value.async_get = lambda plug_id: self.entry if plug_id == "a" else None
        self.fired = []
        self.module.async_track_point_in_utc_time = lambda hass, cb, when: self.fired.append((when, cb)) or (lambda: None)
        self.manager = self.module.PlugManager(self.hass)
        self.manager._async_save = lambda: None
        self.manager._async_notify = lambda: None
        self.manager._async_update_watch = lambda: None
        self.switched = []

        def create_task(coro):
            coro.close()

        self.hass.async_create_task = create_task
        self.manager._async_call_switch = lambda entity_id, turn_on, context, raise_errors=False: (
            self.switched.append((entity_id, turn_on)) or self._noop()
        )

    @staticmethod
    async def _noop():
        return None

    def countdown(self):
        return self.manager._conf["a"]["countdown"]

    def test_on_plug_turns_off_when_time_is_up(self):
        self.manager.async_set_countdown("a", 90, True)
        self.assertEqual(self.countdown()["action"], "off")
        when, callback = self.fired[-1]
        self.assertEqual(when, self.clock["now"] + timedelta(minutes=90))
        callback(None)
        self.assertEqual(self.switched, [("switch.a", False)])
        self.assertIsNone(self.countdown()["end"])
        self.assertEqual(self.countdown()["minutes"], 90)  # the input is remembered

    def test_off_plug_turns_on_when_time_is_up(self):
        self.states["switch.a"] = "off"
        self.manager.async_set_countdown("a", 15, True)
        self.assertEqual(self.countdown()["action"], "on")
        self.fired[-1][1](None)
        self.assertEqual(self.switched, [("switch.a", True)])

    def test_cancel_keeps_the_duration(self):
        self.manager.async_set_countdown("a", 45, True)
        self.manager.async_set_countdown("a", 45, False)
        self.assertIsNone(self.countdown()["end"])
        self.assertEqual(self.countdown()["minutes"], 45)
        self.assertEqual(self.switched, [])

    def test_remember_without_starting(self):
        self.manager.async_set_countdown("a", 20, None)
        self.assertEqual(self.countdown(), {"minutes": 20, "end": None, "action": None, "due": False})

    def test_unreachable_plug_is_caught_up_later(self):
        self.manager.async_set_countdown("a", 10, True)
        self.states["switch.a"] = "unavailable"
        self.fired[-1][1](None)
        self.assertTrue(self.countdown()["due"])
        self.assertEqual(self.manager._pending["a"], "off")
        self.states["switch.a"] = "on"
        self.manager._async_apply_pending("a")
        self.assertEqual(self.switched, [("switch.a", False)])
        self.assertIsNone(self.countdown()["end"])
        self.assertNotIn("a", self.manager._pending)

    def test_cannot_start_on_unavailable_plug(self):
        self.states["switch.a"] = "unavailable"
        with self.assertRaises(FakeError):
            self.manager.async_set_countdown("a", 10, True)

    def test_countdown_that_ended_while_offline_fires_at_start(self):
        self.manager.async_set_countdown("a", 10, True)
        self.clock["now"] += timedelta(hours=2)  # Home Assistant was down for two hours
        self.manager._async_schedule_countdown("a")
        self.assertEqual(self.switched, [("switch.a", False)])

    def test_plug_is_released_only_by_the_last_card(self):
        self.manager._async_update_guard = lambda: None
        self.manager._async_notify = lambda: None
        self.manager.async_set_claims("one", {"a": "locked"})
        self.manager.async_set_claims("two", {"a": "shown"})
        self.manager.async_set_countdown("a", 10, True)
        conf = self.manager._conf["a"]
        conf["visible"] = True
        conf["schedule"] = {**conf["schedule"], "enabled": True}
        self.manager.async_set_claims("one", {})
        self.assertFalse(conf["locked"])
        self.assertTrue(conf["schedule"]["enabled"])
        self.assertIsNotNone(conf["countdown"]["end"])
        self.manager.async_set_claims("two", {})
        self.assertFalse(conf["visible"])
        self.assertFalse(conf["schedule"]["enabled"])
        self.assertIsNone(conf["countdown"]["end"])

    def test_dashboards_decide_and_moving_a_plug_keeps_it(self):
        self.manager._async_update_guard = lambda: None
        self.manager._async_notify = lambda: None
        self.manager.async_set_claims("one", {"a": "shown"}, {"a": (True, 5)})
        conf = self.manager._conf["a"]
        conf["schedule"] = {**conf["schedule"], "enabled": True}
        self.manager._async_replace_claims({"one": {}, "two": {"a": "shown"}})
        self.assertTrue(conf["schedule"]["enabled"])
        self.assertTrue(conf["guard"])  # moved to another card, still protected
        self.manager._async_replace_claims({"two": {}})
        self.assertFalse(conf["schedule"]["enabled"])

    def test_cards_are_read_from_a_dashboard(self):
        logic = self.module.logic
        config = {"views": [{"sections": [{"cards": [{"type": "vertical-stack", "cards": [
            {"type": "custom:plug-manager-card", "card_id": "x", "areas": ["Kitchen"],
             "guard_entities": ["switch.a"]}]}]}]}]}
        plugs = [
            {"id": "a", "entity_id": "switch.a", "area_id": None, "area": None, "hidden": False},
            {"id": "b", "entity_id": "switch.b", "area_id": "kitchen", "area": "Kitchen", "hidden": False},
            {"id": "c", "entity_id": "switch.c", "area_id": "hall", "area": "Hall", "hidden": False},
        ]
        (card,) = logic.find_cards(config)
        self.assertEqual(logic.card_claims(card, plugs), {"a": "shown", "b": "shown"})

    def test_schedule_without_times_is_off(self):
        logic = self.module.logic
        self.assertFalse(logic.default_schedule()["enabled"])
        self.assertFalse(logic.validate_schedule({"enabled": True, "slots": []})["enabled"])

    def test_protection_is_shared_and_stops_timers(self):
        self.manager._async_update_guard = self.manager._async_notify = lambda: None
        self.manager._async_protect_if_off = lambda plug_id: None
        self.manager.async_set_claims("one", {"a": "shown"})
        self.manager.async_set_countdown("a", 10, True)
        conf = self.manager._conf["a"]
        conf["schedule"] = {**conf["schedule"], "enabled": True}
        self.manager.async_apply_guard("a", True, 10)
        self.assertTrue(conf["guard"] and conf["locked"])
        self.assertFalse(conf["schedule"]["enabled"])
        self.assertIsNone(conf["countdown"]["end"])
        self.manager.async_apply_guard("a", False, 9)  # older change from another card
        self.assertTrue(conf["guard"])
        self.manager.async_apply_guard("a", False, 11)
        self.assertFalse(conf["guard"] or conf["locked"])

    def test_invalid_duration(self):
        for bad in (0, 6000, -1):
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                self.manager.async_set_countdown("a", bad, True)


class LoadCacheAndClockTest(unittest.TestCase):
    def setUp(self):
        self.clock = {"now": datetime(2027, 3, 28, 2, 59)}
        self.module = _load_manager(self.clock)
        self.manager = self.module.PlugManager(MagicMock())

    def test_damaged_countdown_is_cleaned_on_load(self):
        async def load():
            return {"plugs": {"a": {"countdown": None}}}

        self.manager._store.async_load = load
        coro = self.manager.async_load()
        with self.assertRaises(StopIteration):
            coro.send(None)
        self.assertIsNone(self.manager._conf["a"]["countdown"]["end"])

    def test_scan_is_cached_until_a_registry_changes(self):
        scans = []
        entry = types.SimpleNamespace(id="a")
        self.manager._async_scan = lambda: scans.append(1) or [{"entry": entry}]
        self.manager._async_update_guard = lambda: None
        self.manager._async_notify = lambda: None
        self.manager._async_find("a")
        self.manager._async_find("a")
        self.assertEqual(len(scans), 1)
        self.manager._async_registry_updated(None)
        self.manager._async_find("a")
        self.assertEqual(len(scans), 2)

    def test_clock_jumps(self):
        windows = []
        self.module.logic.actions_between = lambda schedule, after, upto, sun: windows.append((after, upto)) or []
        self.manager._conf = {"a": self.module._default_conf()}
        self.manager._async_save = lambda: None
        for now in (
            datetime(2027, 3, 28, 2, 59),
            datetime(2027, 3, 28, 4, 0),  # clocks jump forward
            datetime(2027, 10, 31, 3, 59),
            datetime(2027, 10, 31, 3, 0),  # clocks go back: nothing runs again
        ):
            self.manager._async_tick(now)
        self.assertEqual(windows[1], (datetime(2027, 3, 28, 2, 59), datetime(2027, 3, 28, 4, 0)))
        self.assertEqual(len(windows), 3)


if __name__ == "__main__":
    unittest.main()
