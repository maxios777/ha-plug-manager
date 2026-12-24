"""WebSocket API used by the Plug Manager card.

Every logged-in user may list, switch, rename and schedule plugs that an admin
has shared and not locked. Sharing, locking and protection are admin-only.
"""

from __future__ import annotations

from typing import Any

import voluptuous as vol

from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError

from .const import DOMAIN
from .manager import PlugManager


@callback
def async_register(hass: HomeAssistant) -> None:
    """Register all commands."""
    for command in (
        ws_list,
        ws_subscribe,
        ws_configure,
        ws_claims,
        ws_schedule,
        ws_countdown,
        ws_switch,
        ws_option,
    ):
        websocket_api.async_register_command(hass, command)


def _manager(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> PlugManager | None:
    manager: PlugManager | None = hass.data.get(DOMAIN)
    if manager is None:
        connection.send_error(msg["id"], "not_loaded", "not_loaded")
    return manager


def _checked_manager(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> PlugManager | None:
    """Return the manager if the plug exists and the user may use it."""
    manager = _manager(hass, connection, msg)
    if manager is None:
        return None
    if not manager.is_plug(msg["plug_id"]):
        connection.send_error(msg["id"], websocket_api.ERR_NOT_FOUND, "plug_not_found")
        return None
    if not manager.can_control(msg["plug_id"], connection.user.is_admin):
        connection.send_error(
            msg["id"], websocket_api.ERR_UNAUTHORIZED, "plug_not_allowed"
        )
        return None
    return manager


@websocket_api.websocket_command({vol.Required("type"): "plug_manager/list"})
@callback
def ws_list(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Return the plugs this user may see."""
    if (manager := _manager(hass, connection, msg)) is None:
        return
    connection.send_result(msg["id"], manager.async_list(connection.user.is_admin))


@websocket_api.websocket_command({vol.Required("type"): "plug_manager/subscribe"})
@callback
def ws_subscribe(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Send an event whenever the plug list may have changed."""
    if (manager := _manager(hass, connection, msg)) is None:
        return

    @callback
    def forward() -> None:
        connection.send_message(websocket_api.event_message(msg["id"], {"event": "changed"}))

    connection.subscriptions[msg["id"]] = manager.async_add_listener(forward)
    connection.send_result(msg["id"])


@websocket_api.websocket_command(
    {
        vol.Required("type"): "plug_manager/configure",
        vol.Required("plug_id"): str,
        vol.Optional("visible"): bool,
        vol.Optional("locked"): bool,
        vol.Optional("guard"): bool,
        vol.Optional("known"): bool,
    }
)
@websocket_api.require_admin
@callback
def ws_configure(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Share, lock or protect a plug (admins only)."""
    if (manager := _manager(hass, connection, msg)) is None:
        return
    if not manager.is_plug(msg["plug_id"]):
        connection.send_error(msg["id"], websocket_api.ERR_NOT_FOUND, "plug_not_found")
        return
    changes = {
        key: msg[key] for key in ("visible", "locked", "guard", "known") if key in msg
    }
    manager.async_configure(msg["plug_id"], changes)
    connection.send_result(msg["id"])


@websocket_api.websocket_command(
    {
        vol.Required("type"): "plug_manager/claims",
        vol.Required("card_id"): vol.All(str, vol.Length(min=1, max=64)),
        vol.Required("claims"): {str: vol.In(["shown", "locked"])},
        vol.Optional("guard"): {str: vol.ExactSequence([bool, int])},
    }
)
@websocket_api.require_admin
@callback
def ws_claims(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Set which plugs one card shows, locks or protects (admins only)."""
    if (manager := _manager(hass, connection, msg)) is None:
        return
    claims = {
        plug_id: kind for plug_id, kind in msg["claims"].items() if manager.is_plug(plug_id)
    }
    manager.async_set_claims(msg["card_id"], claims, msg.get("guard"))
    connection.send_result(msg["id"])


@websocket_api.websocket_command(
    {
        vol.Required("type"): "plug_manager/schedule",
        vol.Required("plug_id"): str,
        vol.Required("schedule"): dict,
    }
)
@callback
def ws_schedule(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Store the timer of a plug."""
    if (manager := _checked_manager(hass, connection, msg)) is None:
        return
    try:
        manager.async_set_schedule(msg["plug_id"], msg["schedule"])
    except ValueError as err:
        connection.send_error(msg["id"], websocket_api.ERR_INVALID_FORMAT, str(err))
        return
    connection.send_result(msg["id"])


@websocket_api.websocket_command(
    {
        vol.Required("type"): "plug_manager/countdown",
        vol.Required("plug_id"): str,
        vol.Required("minutes"): int,
        vol.Optional("enabled"): bool,
    }
)
@callback
def ws_countdown(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Remember the countdown duration of a plug and start or stop the countdown."""
    if (manager := _checked_manager(hass, connection, msg)) is None:
        return
    try:
        manager.async_set_countdown(msg["plug_id"], msg["minutes"], msg.get("enabled"))
    except ValueError as err:
        connection.send_error(msg["id"], websocket_api.ERR_INVALID_FORMAT, str(err))
        return
    except HomeAssistantError as err:
        connection.send_error(msg["id"], websocket_api.ERR_HOME_ASSISTANT_ERROR, str(err))
        return
    connection.send_result(msg["id"])


@websocket_api.websocket_command(
    {
        vol.Required("type"): "plug_manager/switch",
        vol.Required("plug_id"): str,
        vol.Required("on"): bool,
    }
)
@websocket_api.async_response
async def ws_switch(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Switch a plug on or off."""
    if (manager := _checked_manager(hass, connection, msg)) is None:
        return
    try:
        await manager.async_switch(msg["plug_id"], msg["on"], connection.context(msg))
    except HomeAssistantError as err:
        connection.send_error(msg["id"], websocket_api.ERR_HOME_ASSISTANT_ERROR, str(err))
        return
    connection.send_result(msg["id"])


@websocket_api.websocket_command(
    {
        vol.Required("type"): "plug_manager/option",
        vol.Required("plug_id"): str,
        vol.Required("option"): vol.In(["restore", "led"]),
        vol.Required("value"): vol.Any(str, bool),
    }
)
@websocket_api.async_response
async def ws_option(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Set the power-on behaviour or the LED of a plug."""
    if (manager := _checked_manager(hass, connection, msg)) is None:
        return
    try:
        await manager.async_set_option(
            msg["plug_id"], msg["option"], msg["value"], connection.context(msg)
        )
    except ValueError as err:
        connection.send_error(msg["id"], websocket_api.ERR_INVALID_FORMAT, str(err))
        return
    except HomeAssistantError as err:
        connection.send_error(msg["id"], websocket_api.ERR_HOME_ASSISTANT_ERROR, str(err))
        return
    connection.send_result(msg["id"])
