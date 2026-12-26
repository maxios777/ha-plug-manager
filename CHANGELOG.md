# Changelog

## [1.3.3] - 2026-12-26

### Added

- Timer: buttons +60, +30 and +5 minutes add to the typed time, and "Clear" sets it to zero.

### Changed

- README rewritten for the current card, also in Russian and Ukrainian.

## [1.3.2] - 2026-12-26

### Changed

- Card editor: the list to choose from takes the place of the chosen plugs or rooms.
- Card editor: "show hidden" is a button next to "Cancel", only while adding a plug.
- Card editor: the currency field appears once a price is entered.
- "Hide help texts" also hides the note under the values that says which price the cost uses.

## [1.3.1] - 2026-12-26

### Changed

- Links in the README, the integration and the card point to this fork.
- The list of plugs is remembered until a registry changes, instead of being searched for on every request.
- Opening a plug on the card scrolls the page to show its details.

### Fixed

- Summer time: switching times in the skipped hour now run right after the clocks jump forward, and
  times in the repeated hour run only once.
- A damaged stored countdown can no longer stop the timers.

## [1.3] - 2026-12-25

### Changed

- The card is split into modules in `frontend/modules/` (card, editor, schedule, charts, ui, utils, const). It looks and behaves as before.

## [1.2.2] - 2026-12-24

### Changed

- Switch-off protection belongs to the plug and shows on every card. It is applied when the card is saved.
- Turning protection on switches the timer off (it is kept) and cancels the countdown.
- A protected plug is switched on again after 3, 10 and 30 seconds, also when it comes back from being
  unreachable. If that fails, or it keeps switching off, a notification says so.
- Locked and protected plugs are highlighted while on; protected plugs show a shield.
- Card editor: while the list of things to add is open, its button turns red and reads "Cancel".
- The timer of a locked or protected plug is shown to everyone, but cannot be changed.
- The status line says "Protected" for protected plugs.
- Card editor: the theme field is empty when no theme is chosen.
- The lock description no longer says that administrators can switch a locked plug.

## [1.2.1] - 2026-12-24

### Changed

- "Protected" is now "Switch-off protection". It can be activated only while the plug is on.
- Card editor, room: the plug's room from Home Assistant is preselected; "As in Home Assistant" is gone. Another
  room applies to this card only.

### Fixed

- Removing a plug from its last card lifts lock, protection and sharing, cancels the countdown and switches the
  timer off (the timer is kept for when the plug is added again).
- A plug on several cards keeps its timer until the last card drops it.
- Deleting a card or a whole dashboard releases its plugs: the server reads the saved dashboards. If one of
  them cannot be read, nothing is removed.
- Copies of a card with the same `card_id` no longer overwrite each other.
- The timer switch is off for a plug without any times; it turns on when the first time is added.
- The editor preview and dashboard edit mode no longer send unsaved changes to the server.

## [1.2] - 2026-12-23

### Added

- Card editor: switch for the counter of switched-on plugs (on by default).
- Card editor: "Hidden" switch that offers hidden plugs in the list. Hidden plugs are shown only when picked;
  areas ignore them.

### Changed

- Switches in the card and the editor use the standard Home Assistant switch.
- Card title: prefilled with the default name; clear it to remove the heading.
- Plug icons in the editor are the same as in Home Assistant.
- "Hide hints" also hides the history and timer hints.

## [1.1] - 2026-12-23

### Changed

- Card editor: "Add" opens a searchable list with icons above the button, for plugs and areas.
- Card editor: "Highlight power" moved below the own colour option.
- Shorter help texts in the card editor.

## [0.5.2] - 2026-12-17

### Added

- **Visual card editor** for title, area, electricity price and currency. The area is picked from the
  areas in Home Assistant.

## [0.5.1] - 2026-12-17

### Added

- **`area:` card option** shows only the plugs in one area, by name or area id, so each room view can have
  its own card ([#1](https://github.com/ESDN83/ha-plug-manager/issues/1)). The gear still manages all plugs.

## [0.5.0] - 2026-12-01

Sunrise and sunset in the timer. Asked for on the Home Assistant forum, for Christmas lights that follow
the sun.

### Updating

Restart Home Assistant after the update (the timer runs in the integration).

### Added

- **Sunrise and sunset times.** Each on/off time is a fixed time, sunrise or sunset, optionally up to two
  hours earlier or later (“30 min before sunset”). Sun times are calculated for every day from the home
  location set in Home Assistant.
- **Sunset to sunrise** runs overnight and follows the seasons.
- **Mixed slots** such as “sunset to 23:00” or “06:30 to sunrise”. A slot that runs within the day doesn't
  switch on days where its off time comes before its on time (e.g. the sun is already up at 06:30).
- **Today's times in the card** below each timer entry, e.g. “Today: on 15:46 · off 08:01 (next day)”.
- A time can be set to **Never** to have a slot only switch on or only switch off.

### Fixed

- Drop-down lists were hard to read in dark themes.

## [0.4.3] - 2026-12-01

### Fixed

- **New card versions load on the next page load.** The card is served under `/api/plug_manager/`, which
  Home Assistant's service worker always fetches from the network, instead of a path it served from its
  cache for up to a day.

## [0.4.2] - 2026-12-01

### Added

- **Card suggestion when adding a card by entity**: picking a plug suggests the Plug Manager card.

## [0.4.1] - 2026-12-01

### Fixed

- The card is served with `Cache-Control: no-cache`.

## [0.4.0] - 2026-12-01

### Added

- **Costs for everyone**: “≈ … in 30 days” on the energy tile and costs in the consumption chart.
  - Fixed price from the Energy dashboard: consumption × price.
  - Price sensor (Tibber, Nord Pool, …): hourly consumption × the mean price of the same hour, from Home
    Assistant's long-term statistics. Nothing extra is stored.
  - Card options `price:` and `currency:`.

## [0.3.1] - 2026-12-01

### Added

- **Icon and logo** for the Marketplace, the integrations page and the card picker.
- **Card preview** in the card picker.

## [0.3.0] - 2026-12-01

### Added

- **Missed switching times are caught up.** A plug that is unreachable at a switching time is switched as
  soon as it is reachable again; after a restart of Home Assistant, switching times that fell into the
  downtime are caught up (up to 7 days back, only the latest one counts).

## [0.2.0] - 2026-11-30

### Added

- **Choose the room of a plug in the card.** The list shows the Home Assistant areas grouped by floor;
  the plug's device moves to the chosen area.

### Fixed

- The manufacturer was repeated in the plug details line.

## [0.1.1] - 2026-11-30

### Added

- Electricity price taken from the Energy dashboard settings.
- Install buttons and screenshots in the README.

### Fixed

- Stricter discovery: switches of generic platforms (MQTT, ESPHome, Tuya, …) are only offered when they
  look like a plug, so air conditioner modes and similar switches no longer show up.

## [0.1.0] - 2026-11-30

First version.

- One card for everyone; admins open the settings with the gear icon and share, hide, lock and protect
  plugs.
- Rename plugs from the dashboard without changing entity IDs.
- Timer per plug: several on/off times, weekdays, overnight times and an optional date range.
- Power, energy, voltage, current and temperature when the plug has them, with history for 24 hours or
  30 days; power-on behaviour and LED switch when the device offers them.
- New plugs show up by themselves in the settings view.
- English and German, phone and wide layouts.
