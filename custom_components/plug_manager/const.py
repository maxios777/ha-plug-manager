"""Constants for Plug Manager."""

DOMAIN = "plug_manager"
VERSION = "1.3.2"

STORAGE_KEY = "plug_manager.plugs"
STORAGE_VERSION = 1

CARD_FILE = "plug-manager-card.js"
# Under /api/ so Home Assistant's service worker always fetches it from the network.
CARD_URL = f"/api/plug_manager/{CARD_FILE}"
# The card imports "./modules/<name>.js", relative to its own address.
MODULE_URL = "/api/plug_manager/modules/{filename}"
# Card texts, one JSON file per language (the "common" section of translations/<code>.json).
LANG_URL = "/api/plug_manager/lang/{filename}"
LANG_URL_BASE = "/api/plug_manager/lang/"

DATA_FRONTEND = "plug_manager_frontend_registered"
DATA_WEBSOCKET = "plug_manager_websocket_registered"

# Seconds to wait before a protected plug is switched back on.
# Protection: waits before each attempt to switch on again, and before checking the result.
GUARD_RETRY_DELAYS = (3, 10, 30)
GUARD_CHECK_DELAY = 2
# A plug that keeps switching off (overload?) is left off after this many restores in the window.
GUARD_MAX_RESTORES = 3
GUARD_WINDOW = 600
