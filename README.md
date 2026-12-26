<img src="custom_components/plug_manager/brand/icon@2x.png" alt="Plug Manager icon" width="96">

> Fork of [ESDN83/ha-plug-manager](https://github.com/ESDN83/ha-plug-manager), developed independently.

# Plug Manager for Home Assistant

[![Validate](https://github.com/maxios777/ha-plug-manager/actions/workflows/validate.yml/badge.svg)](https://github.com/maxios777/ha-plug-manager/actions/workflows/validate.yml)
[![HACS Custom](https://img.shields.io/badge/HACS-Custom-41BDF5.svg)](https://hacs.xyz/docs/faq/custom_repositories)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

A family-friendly dashboard card for smart plugs, with a small integration behind it.

Everyone in the household gets **one simple card**: switch a plug, give it a name, set the times it should
turn on and off, and look at its consumption. Admins open a settings view with the **gear icon** in the same
card and decide which plugs everyone can see and which ones are **locked**, so nobody switches off the garage
door or the fridge by accident.

**Install:**

[![Open your Home Assistant instance and open Plug Manager in the Marketplace or HACS.](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=maxios777&repository=ha-plug-manager&category=integration)

The button opens Plug Manager in the Marketplace (Home Assistant 2026.11 or newer) or in HACS on older
versions. Install it, restart Home Assistant and set up the integration when the Marketplace offers it (or under
Settings → Devices & services → Add integration → Plug Manager).

> Status: early version. Feedback and issues are welcome. What each version changes:
> [releases](https://github.com/maxios777/ha-plug-manager/releases) and [CHANGELOG.md](CHANGELOG.md).

*Deutsche Kurzbeschreibung weiter unten.*

## Screenshots

| Everyone: switch, rename, timer | Wide dashboards, dark theme | Admins: share and lock |
|---|---|---|
| <img src="docs/images/phone-user.png" alt="Phone view with an expanded plug showing the timer" width="260"> | <img src="docs/images/tablet-dark.png" alt="Tablet view in a dark theme with timer, values and history side by side" width="320"> | <img src="docs/images/phone-admin.png" alt="Admin view with visible and locked switches per plug" width="260"> |

<img src="docs/images/desktop-values.png" alt="Desktop view: plugs in two columns, power history and consumption per hour side by side" width="900">

*Screenshots use demo data.*

## Features

- **One card for everyone.** People without admin rights only see the plugs an admin has shared. Admins
  switch to the settings view with the gear icon.
- **Rename from the dashboard.** Only the displayed name changes – entity IDs never change, so automations,
  scripts and dashboards keep working (details below).
- **Move plugs between rooms.** Portable plugs change rooms; pick the room in the card and Home Assistant's
  areas follow, so room-based dashboards and automations see the plug in its new place.
- **Timer per plug.** Several on/off times, weekdays, overnight times, and an optional date range
  (e.g. Christmas lights from 1 December to 6 January). Each time is a fixed time or **sunrise/sunset**, optionally
  earlier or later (“30 min before sunset”), so “sunset to sunrise” works too. The timer runs inside Home
  Assistant and catches up switching times that a plug missed while it was unreachable or Home Assistant was
  offline.
- **Only what the plug supports.** Power, total energy, voltage, current and temperature are shown when the
  plug has those sensors. Power-on behaviour after a power failure and the LED switch appear only if the
  device offers them.
- **History on tap.** Tap a value to see its history for 24 hours or 30 days, energy as consumption per
  hour/day. On wide screens several charts sit side by side.
- **Locking and protection.** Locked plugs can't be switched or scheduled from the card. Optional
  protection switches a locked plug back on right away if it goes off anyway and leaves a notification.
- **New plugs show up by themselves** under “New plugs” in the settings view, ready to be shared or kept
  hidden.
- **Responsive.** Works on phones and makes use of wide dashboards (two-column details, plug grid).
- **English and German**, following the user's Home Assistant language.

Supported out of the box: switches with the device class `outlet`, plus switches from ZHA, Zigbee2MQTT/MQTT,
Matter, FRITZ!DECT, Shelly, Tasmota, TP-Link, Tuya, Z-Wave, ESPHome, Hue, deCONZ, HomeKit and a few more.
Sensors and settings of the same device are matched automatically, also on power strips with several outlets.

## Installation

### Marketplace or HACS

1. Use the **Install** button above. Without it, add `https://github.com/maxios777/ha-plug-manager` as a
   custom repository of the type **Integration** (Marketplace: Settings → Marketplace → ⋮; HACS: ⋮ →
   Custom repositories).
2. Install **Plug Manager** and restart Home Assistant.
3. Go to **Settings → Devices & services → Add integration** and add **Plug Manager**.
4. Edit a dashboard, add the card **Plug Manager** (or `type: custom:plug-manager-card`).
5. Open the card's settings with the gear icon and share the plugs everyone should see.

The integration serves the card itself and loads it on every dashboard – no extra resource needed. It is
served under `/api/plug_manager/` with `Cache-Control: no-cache`: Home Assistant's service worker always
fetches `/api/` from the network (other files come from its cache first), so after an update browsers and the
companion apps use the new card on the next page load, without clearing any cache. Updates that change only
the card don't need a restart of Home Assistant.

### Manual

Copy `custom_components/plug_manager` into your `config/custom_components` folder, restart Home Assistant
and continue with step 3 above.

## Card options

All options can be set in the card's visual editor, or in YAML:

```yaml
type: custom:plug-manager-card
title: Plugs          # optional, default "Plugs" / "Steckdosen"
price: 0.30           # optional, overrides the electricity price (0 hides costs)
currency: EUR         # optional, default: the currency set in Home Assistant
area: Landing         # optional, only show plugs in this area (name or area id)
```

With `area:` you can put one card in each room view. The gear still opens the settings for all plugs; the room
of a plug is set there or in Home Assistant.

All other settings (shared, locked, timers) are stored by the integration and are the same on every device
and for every user.

### Electricity price and costs

You usually don't need to set a price: the card takes it from the **Energy dashboard settings** of Home
Assistant (Settings → Dashboards → Energy → Electricity grid). Costs are shown on the energy tile
(“≈ … in 30 days”) and in the consumption chart (24 hours / 30 days).

| Price in the Energy dashboard | How costs are calculated |
|---|---|
| Fixed price | consumption × price |
| Price sensor (Tibber, Nord Pool, Octopus, EPEX, a template sensor, …) | hourly consumption × the mean price of the same hour, added up |
| Price sensor without long-term statistics (e.g. an `input_number`) | consumption × current price, marked as an estimate |
| `price:` set in the card | consumption × that price (`price: 0` hides costs) |

The card stores nothing for this. It reads Home Assistant's **long-term statistics**, the hourly values Home
Assistant keeps for every sensor with a `state_class` and never purges (unlike the raw history, which is
deleted after 10 days by default). Plug energy sensors and common price sensors have them; give a template
price sensor `state_class: measurement` to get exact costs. Units like `EUR/kWh`, `ct/kWh` and `EUR/MWh` are
converted.

## Who may do what

| | Everyone | Admins |
|---|---|---|
| See shared plugs, switch them, rename them, change their room, set their timers | ✓ | ✓ |
| See locked plugs and their values | ✓ (if shared) | ✓ |
| Switch or schedule locked plugs from the card | – | – (unlock first) |
| Share, hide, lock and protect plugs | – | ✓ |

The checks run in the integration, not only in the card.

## How renaming works

Renaming never touches entity IDs. Automations, scripts, scenes and dashboards refer to entities by their ID
and keep working.

- A device with a **single plug** (most smart plugs) is renamed as a whole, so its sensors follow
  (“Christmas tree”, “Christmas tree Power”, …).
- An outlet of a **power strip** gets its own entity name; the strip keeps its name.

Since Home Assistant 2026.11, names are composed of device and entity names. Voice assistants use the new
name; aliases you set before are kept.

## How rooms work

The room list shows your Home Assistant areas, grouped by floor. Choosing a room sets the area of the plug's
device, so its power and energy sensors move along; a room set directly on the switch entity is cleared so the
plug follows its device. On a power strip the room applies to the whole strip. Entity and device IDs never
change. Keep in mind that automations targeting an area (e.g. “turn off everything in the living room”) now
include the plug in its new room – that is usually the point of moving it.

## Timer details

- Times use the Home Assistant time zone.
- An off time earlier than the on time means “the next morning” (e.g. on 22:00, off 01:00).
- **Sunrise and sunset** are calculated for every day from the home location set in Home Assistant
  (Settings → System → General), with an offset of up to two hours earlier or later. The card shows today's
  resulting times below each entry.
  - Sunset to sunrise runs overnight, every night, following the seasons.
  - With a fixed time and a sun time, the slot runs overnight when it goes from the evening into the morning
    (“sunset to 01:00”, “22:00 to sunrise”). Otherwise it stays within the day, and on days where the off time
    comes before the on time it doesn't switch at all: “06:30 to sunrise” only switches while the sun rises
    after 06:30, “sunset to 21:00” only while the sun sets before 21:00.
  - Where the sun doesn't rise or set on a day (polar day or night), sun times are skipped.
- **Missed switching times are caught up.** If a plug is unreachable at a switching time, Plug Manager
  switches it as soon as it is reachable again (the card shows “switches off once reachable”). After a
  restart of Home Assistant, switching times that fell into the downtime are caught up the same way (up to
  7 days back). Only the latest missed action counts: a plug that missed “on 16:00” and “off 23:30” is just
  switched off.
- Manual switching is respected: a plug switched by hand while it was reachable is not changed back; the next
  timer event applies as usual.

## Protection details

Protection only applies to locked plugs. When such a plug changes from on to off – by hand, by an
automation or by the device – Plug Manager switches it back on after two seconds and creates a persistent
notification. Its own timer events are not undone. Protection cannot help if the plug loses power or
connection.

## Development

- Pure logic (schedules, discovery matching) lives in `custom_components/plug_manager/logic.py` and is tested
  without Home Assistant: `python -m unittest discover -s tests -v`.
- The card is plain JavaScript without a build step:
  `custom_components/plug_manager/frontend/plug-manager-card.js`.
- `dev/harness.html` renders the card with a mocked Home Assistant at phone, tablet and desktop widths. Serve
  the repository folder with any static web server (e.g. `python -m http.server`) and open
  `/dev/harness.html`.
- Brand images (Home Assistant 2026.3+ serves them from `custom_components/plug_manager/brand/`, also for the
  Marketplace and the update entity) are rendered from `dev/brand.html` with a headless browser at the exact
  size and a transparent background.

---

## Deutsch

**Plug Manager** ist eine einfache Steckdosen-Karte für die ganze Familie. Alle sehen die freigegebenen
Steckdosen, können sie schalten, umbenennen, Zeitschaltungen einstellen (mehrere Zeiten, Wochentage,
Uhrzeit oder Sonnenauf-/-untergang mit Versatz wie „30 Min. vorher“, Zeitraum wie „nur an Weihnachten“) und
Verbrauch und Verlauf ansehen. Admins öffnen über das **Zahnrad** in
derselben Karte die Verwaltung: Steckdosen freigeben, ausblenden, **sperren** und optional **schützen**
(gesperrte Steckdose geht sofort wieder an, falls sie ausgeschaltet wird).

Umbenennen ändert nur den angezeigten Namen, nie die Entitäts-ID – Automationen und Skripte laufen weiter.
Den Raum wählt man direkt in der Karte (praktisch für mobile Steckdosen); er wird als Bereich in Home Assistant
gesetzt, raumbasierte Dashboards und Automationen sehen die Steckdose dann im neuen Raum.
Den Strompreis für die Kostenanzeige übernimmt die Karte automatisch aus den Energie-Einstellungen von Home
Assistant (fester Preis oder Preis-Sensor, z. B. Tibber); mit `price:` in der Karte lässt er sich überschreiben.
Im Karteneditor (oder mit `area: Wohnzimmer` in YAML) lässt sich ein Bereich wählen; dann zeigt die Karte nur die Steckdosen dieses Raums, z. B. für eine Karte pro Raumansicht.

<img src="docs/images/phone-german.png" alt="Kartenansicht auf Deutsch ohne Admin-Rechte" width="260">

Installation: siehe oben (HACS → Benutzerdefinierte Repositories → Typ „Integration“, danach die Integration
„Plug Manager“ hinzufügen und die Karte aufs Dashboard legen).

## License

MIT, see [LICENSE](LICENSE).
