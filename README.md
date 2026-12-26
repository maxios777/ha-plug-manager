<img src="custom_components/plug_manager/brand/icon@2x.png" alt="Plug Manager" width="96">

# Plug Manager for Home Assistant

[English](README.md) · [Русский](README.ru.md) · [Українська](README.uk.md)

[![Validate](https://github.com/maxios777/ha-plug-manager/actions/workflows/validate.yml/badge.svg)](https://github.com/maxios777/ha-plug-manager/actions/workflows/validate.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

A dashboard card for smart plugs with a small integration behind it: switching, timers, schedules and consumption in one place.

> Fork of [ESDN83/ha-plug-manager](https://github.com/ESDN83/ha-plug-manager), developed independently.

## Screenshots

*Screenshots show an earlier version with demo data.*

| | | |
|---|---|---|
| <img src="docs/images/phone-user.png" alt="Phone" width="260"> | <img src="docs/images/tablet-dark.png" alt="Tablet, dark theme" width="320"> | <img src="docs/images/phone-admin.png" alt="Administrator" width="260"> |

<img src="docs/images/desktop-values.png" alt="Desktop" width="900">

## Features

- **Card editor.** Pick plugs or whole rooms, give them a name and a room for this card. Entity IDs and Home Assistant itself are not changed.
- **Countdown timer.** Type the time or use +5, +30, +60 and Clear. It switches the plug to the opposite state when the time is up.
- **Weekly schedule.** Several times, weekdays, overnight times, date ranges, sunrise and sunset with an offset.
- **Missed switching is caught up** after a plug was unreachable or Home Assistant was offline.
- **Values and history.** Power, energy, voltage, current, temperature and costs, if the plug has the sensors.
- **Device settings.** Behaviour after a power failure and the LED, if the device offers them.
- **Lock and switch-off protection.**
- **Languages:** English, German, Russian, Ukrainian.

## Installation

Home Assistant 2024.8 or newer.

### HACS

[![HACS](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=maxios777&repository=ha-plug-manager&category=integration)

1. Press the button, or add `https://github.com/maxios777/ha-plug-manager` as a custom repository of the type **Integration**.
2. Install **Plug Manager** and restart Home Assistant.
3. **Settings → Devices & services → Add integration → Plug Manager**.
4. Add the **Plug Manager** card to a dashboard and pick your plugs in its editor.

### From the ZIP (any version)

1. Download `plug_manager.zip` from [Releases](https://github.com/maxios777/ha-plug-manager/releases).
2. Delete `config/custom_components/plug_manager` if it exists.
3. Unpack the archive into `config/custom_components/` and restart Home Assistant.

Settings are kept in `config/.storage/`. Make a backup before going back to an older version.

## Card configuration

Everything can be set in the visual editor. The same in YAML:

```yaml
type: custom:plug-manager-card
title: Plugs
show_count: true
entities:
  - switch.kettle
  - switch.heater
areas: []
names:
  switch.kettle: Kettle
locked_entities:
  - switch.heater
price: 0.30
currency: EUR
power_badge: true
expand_style: panel   # none | panel | accent
theme: default
accent_color: [255, 152, 0]
hide_help: false
```

The editor also writes `card_id`, `version` and a few other service keys; leave them as they are.

## Timer and schedule

- Times use the Home Assistant time zone. An off time earlier than the on time means the next morning.
- Only the latest missed action is applied, looking back up to 7 days.
- When the clocks jump forward, skipped times run right after the jump; repeated times run once.

## Lock and protection

- A **locked** plug cannot be switched or scheduled from this card.
- **Switch-off protection** belongs to the plug and can be turned on while the plug is on. It turns the timer off, and switches the plug on again if something switches it off. After repeated failures a notification is shown.
- Neither is a security feature: Home Assistant's own controls still work, and nothing can power a plug that has lost power or connection.

## Costs

The price comes from the card (`price`, `0` hides costs) or else from the Energy dashboard: a fixed price or a price sensor.

## Development

Tests: `python -m unittest discover -s tests -v`. The card is plain JavaScript without a build step, in `custom_components/plug_manager/frontend/`.

## License

MIT, see [LICENSE](LICENSE). Changes: [CHANGELOG.md](CHANGELOG.md).
