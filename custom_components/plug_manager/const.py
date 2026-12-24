"""Constants for Plug Manager."""

DOMAIN = "plug_manager"
VERSION = "1.2.1"

STORAGE_KEY = "plug_manager.plugs"
STORAGE_VERSION = 1

CARD_FILE = "plug-manager-card.js"
# Under /api/ so Home Assistant's service worker always fetches it from the network.
CARD_URL = f"/api/plug_manager/{CARD_FILE}"
# Card texts, one JSON file per language (the "common" section of translations/<code>.json).
LANG_URL = "/api/plug_manager/lang/{filename}"
LANG_URL_BASE = "/api/plug_manager/lang/"

DATA_FRONTEND = "plug_manager_frontend_registered"
DATA_WEBSOCKET = "plug_manager_websocket_registered"

# Seconds to wait before a protected plug is switched back on.
GUARD_DELAY = 2
