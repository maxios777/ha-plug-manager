<img src="custom_components/plug_manager/brand/icon@2x.png" alt="Plug Manager" width="96">

# Plug Manager for Home Assistant

[English](README.md) · [Русский](README.ru.md) · [Українська](README.uk.md)

[![Validate](https://github.com/maxios777/ha-plug-manager/actions/workflows/validate.yml/badge.svg)](https://github.com/maxios777/ha-plug-manager/actions/workflows/validate.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

Карточка для умных розеток и небольшая интеграция к ней: включение, таймеры, расписание и расход в одном месте.

> Форк [ESDN83/ha-plug-manager](https://github.com/ESDN83/ha-plug-manager), развивается самостоятельно.

## Скриншоты

*На скриншотах более ранняя версия с демонстрационными данными.*

| | | |
|---|---|---|
| <img src="docs/images/phone-user.png" alt="Phone" width="260"> | <img src="docs/images/tablet-dark.png" alt="Tablet, dark theme" width="320"> | <img src="docs/images/phone-admin.png" alt="Administrator" width="260"> |

<img src="docs/images/desktop-values.png" alt="Desktop" width="900">

## Возможности

- **Редактор карточки.** Выбор розеток или целых комнат, свои названия и комнаты для этой карточки. ID объектов и сам Home Assistant не меняются.
- **Таймер.** Введите время или используйте +5, +30, +60 и «Очистить». По истечении времени розетка переключится в противоположное состояние.
- **Расписание.** Несколько интервалов, дни недели, переход через полночь, период дат, восход и закат со смещением.
- **Пропущенные переключения выполняются**, когда розетка снова доступна или Home Assistant запущен.
- **Значения и история.** Мощность, энергия, напряжение, ток, температура и стоимость, если у розетки есть такие датчики.
- **Настройки устройства.** Поведение после отключения питания и светодиод, если устройство это поддерживает.
- **Блокировка и защита от выключения.**
- **Языки:** английский, немецкий, русский, украинский.

## Установка

Нужен Home Assistant 2024.8 или новее.

### Через HACS

[![HACS](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=maxios777&repository=ha-plug-manager&category=integration)

1. Нажмите кнопку или добавьте `https://github.com/maxios777/ha-plug-manager` как пользовательский репозиторий типа **Интеграция**.
2. Установите **Plug Manager** и перезапустите Home Assistant.
3. **Настройки → Устройства и службы → Добавить интеграцию → Plug Manager**.
4. Добавьте карточку **Plug Manager** на панель и выберите розетки в редакторе.

### Из ZIP (любая версия)

1. Скачайте `plug_manager.zip` из [релизов](https://github.com/maxios777/ha-plug-manager/releases).
2. Удалите `config/custom_components/plug_manager`, если эта папка есть.
3. Распакуйте архив в `config/custom_components/` и перезапустите Home Assistant.

Настройки хранятся в `config/.storage/`. Перед откатом на старую версию сделайте резервную копию.

## Настройка карточки

Всё настраивается в визуальном редакторе. То же самое в YAML:

```yaml
type: custom:plug-manager-card
title: Розетки
show_count: true
entities:
  - switch.kettle
  - switch.heater
areas: []
names:
  switch.kettle: Чайник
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

Редактор также добавляет `card_id`, `version` и другие служебные ключи, не меняйте их.

## Таймер и расписание

- Используется часовой пояс Home Assistant. Если время выключения раньше времени включения, это следующее утро.
- Выполняется только последнее пропущенное действие, не старше 7 дней.
- При переводе часов вперёд пропущенные переключения выполняются сразу после перевода, при переводе назад повтора нет.

## Блокировка и защита

- **Заблокированную** розетку нельзя переключить из этой карточки или настроить ей расписание.
- **Защита от выключения** относится к розетке и включается, пока розетка включена. Она отключает таймер и снова включает розетку, если её выключили. При повторных неудачах появляется уведомление.
- Это не защита доступа: стандартные элементы Home Assistant продолжают работать. Если нет питания или связи, включить розетку невозможно.

## Стоимость

Цена берётся из карточки (`price`, `0` скрывает стоимость), а если она не задана, то из панели «Энергия»: фиксированная цена или датчик цены.

## Разработка

Тесты: `python -m unittest discover -s tests -v`. Карточка написана на чистом JavaScript без сборки и лежит в `custom_components/plug_manager/frontend/`.

## Лицензия

MIT, см. [LICENSE](LICENSE). Изменения: [CHANGELOG.md](CHANGELOG.md).
