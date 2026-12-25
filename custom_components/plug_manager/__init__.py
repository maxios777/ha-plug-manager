"""Plug Manager: a family-friendly card and backend for smart plugs."""

from __future__ import annotations

import json
import re
from pathlib import Path

from aiohttp import web

from homeassistant.components.frontend import add_extra_js_url
from homeassistant.components.http import HomeAssistantView
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant

from . import websocket
from .const import CARD_FILE, CARD_URL, DATA_FRONTEND, DATA_WEBSOCKET, DOMAIN, LANG_URL, MODULE_URL, VERSION
from .manager import PlugManager

CARD_PATH = Path(__file__).parent / "frontend" / CARD_FILE
MODULES_DIR = CARD_PATH.parent / "modules"
_MODULE_FILE = re.compile(r"^[a-z0-9_]+\.js$")
LANG_DIR = Path(__file__).parent / "translations"
_LANG_FILE = re.compile(r"^[a-z]{2,8}\.json$")


class PlugManagerCardView(HomeAssistantView):
    """Serve the card so browsers and the companion apps always get the current version.

    The URL lives under /api/: Home Assistant's service worker always fetches /api/
    from the network, while it serves other files from its own cache first. Together
    with "no-cache" (revalidate before use) an updated card – e.g. after a Marketplace
    update – is loaded right away, without a restart or clearing any cache.
    """

    url = CARD_URL
    name = "plug_manager:card"
    requires_auth = False  # loaded by the frontend as a module script, like other static files

    async def get(self, request: web.Request) -> web.FileResponse:
        """Return the card file with revalidation headers."""
        response = web.FileResponse(CARD_PATH)
        response.headers["Cache-Control"] = "no-cache"
        return response


class PlugManagerModuleView(HomeAssistantView):
    """Serve the card's modules, with the same revalidation as the card file."""

    url = MODULE_URL
    name = "plug_manager:module"
    requires_auth = False

    async def get(self, request: web.Request, filename: str) -> web.FileResponse:
        """Return one module of the card."""
        path = MODULES_DIR / filename
        if not _MODULE_FILE.match(filename) or not path.is_file():
            raise web.HTTPNotFound()
        response = web.FileResponse(path)
        response.headers["Cache-Control"] = "no-cache"
        return response


def _read_card_texts(path: Path) -> dict[str, str]:
    """Return the "common" section (the card texts) of a translations file."""
    with path.open(encoding="utf-8") as file:
        texts = json.load(file).get("common")
    return texts if isinstance(texts, dict) else {}


class PlugManagerLangView(HomeAssistantView):
    """Serve the card texts: the "common" section of translations/<code>.json."""

    url = LANG_URL
    name = "plug_manager:lang"
    requires_auth = False  # same as the card file

    async def get(self, request: web.Request, filename: str) -> web.StreamResponse:
        """Return the card texts of one language, or 404 if there is none."""
        path = LANG_DIR / filename
        if not _LANG_FILE.match(filename) or not path.is_file():
            raise web.HTTPNotFound()
        hass = request.app["hass"]
        try:
            texts = await hass.async_add_executor_job(_read_card_texts, path)
        except (OSError, ValueError):
            raise web.HTTPNotFound() from None
        return web.json_response({"common": texts}, headers={"Cache-Control": "no-cache"})


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Set up Plug Manager from its config entry."""
    manager = PlugManager(hass)
    await manager.async_load()
    hass.data[DOMAIN] = manager

    if not hass.data.get(DATA_WEBSOCKET):
        websocket.async_register(hass)
        hass.data[DATA_WEBSOCKET] = True

    _register_frontend(hass)
    manager.async_start()
    return True


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Unload Plug Manager. The card stays loaded but reports that it is not set up."""
    manager: PlugManager | None = hass.data.pop(DOMAIN, None)
    if manager is not None:
        await manager.async_stop()
    return True


def _register_frontend(hass: HomeAssistant) -> None:
    """Serve the card and load it on every dashboard (once per Home Assistant run)."""
    if hass.data.get(DATA_FRONTEND):
        return
    hass.http.register_view(PlugManagerCardView())
    hass.http.register_view(PlugManagerModuleView())
    hass.http.register_view(PlugManagerLangView())
    add_extra_js_url(hass, f"{CARD_URL}?v={VERSION}")
    hass.data[DATA_FRONTEND] = True
