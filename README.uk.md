<img src="custom_components/plug_manager/brand/icon@2x.png" alt="Plug Manager" width="96">

# Plug Manager for Home Assistant

[English](README.md) · [Русский](README.ru.md) · [Українська](README.uk.md)

[![Validate](https://github.com/maxios777/ha-plug-manager/actions/workflows/validate.yml/badge.svg)](https://github.com/maxios777/ha-plug-manager/actions/workflows/validate.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

Картка для розумних розеток і невелика інтеграція до неї: увімкнення, таймери, розклад і споживання в одному місці.

> Форк [ESDN83/ha-plug-manager](https://github.com/ESDN83/ha-plug-manager), розвивається самостійно.

## Знімки екрана

*На знімках давніша версія з демонстраційними даними.*

| | | |
|---|---|---|
| <img src="docs/images/phone-user.png" alt="Phone" width="260"> | <img src="docs/images/tablet-dark.png" alt="Tablet, dark theme" width="320"> | <img src="docs/images/phone-admin.png" alt="Administrator" width="260"> |

<img src="docs/images/desktop-values.png" alt="Desktop" width="900">

## Можливості

- **Редактор картки.** Вибір розеток або цілих кімнат, власні назви та кімнати для цієї картки. ID об’єктів і сам Home Assistant не змінюються.
- **Таймер.** Введіть час або скористайтеся +5, +30, +60 та «Очистити». Коли час мине, розетка перемкнеться в протилежний стан.
- **Розклад.** Кілька інтервалів, дні тижня, перехід через північ, період дат, схід і захід сонця зі зміщенням.
- **Пропущені перемикання виконуються**, коли розетка знову доступна або Home Assistant запущено.
- **Значення та історія.** Потужність, енергія, напруга, струм, температура й вартість, якщо розетка має такі датчики.
- **Налаштування пристрою.** Поведінка після вимкнення живлення та світлодіод, якщо пристрій це підтримує.
- **Блокування та захист від вимкнення.**
- **Мови:** англійська, німецька, російська, українська.

## Встановлення

Потрібен Home Assistant 2024.8 або новіший.

### Через HACS

[![HACS](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=maxios777&repository=ha-plug-manager&category=integration)

1. Натисніть кнопку або додайте `https://github.com/maxios777/ha-plug-manager` як власний репозиторій типу **Інтеграція**.
2. Встановіть **Plug Manager** і перезапустіть Home Assistant.
3. **Налаштування → Пристрої та служби → Додати інтеграцію → Plug Manager**.
4. Додайте картку **Plug Manager** на панель і виберіть розетки в редакторі.

### Із ZIP (будь-яка версія)

1. Завантажте `plug_manager.zip` із [релізів](https://github.com/maxios777/ha-plug-manager/releases).
2. Видаліть `config/custom_components/plug_manager`, якщо ця тека є.
3. Розпакуйте архів у `config/custom_components/` і перезапустіть Home Assistant.

Налаштування зберігаються в `config/.storage/`. Перед поверненням до старої версії зробіть резервну копію.

## Налаштування картки

Усе налаштовується у візуальному редакторі. Те саме в YAML:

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

Редактор також додає `card_id`, `version` та інші службові ключі, не змінюйте їх.

## Таймер і розклад

- Використовується часовий пояс Home Assistant. Якщо час вимкнення раніший за час увімкнення, це наступний ранок.
- Виконується лише остання пропущена дія, не старша за 7 днів.
- Під час переведення годинника вперед пропущені перемикання виконуються одразу після переведення, назад повтору немає.

## Блокування та захист

- **Заблоковану** розетку не можна перемкнути з цієї картки чи налаштувати їй розклад.
- **Захист від вимкнення** стосується розетки та вмикається, поки розетка ввімкнена. Він вимикає таймер і знову вмикає розетку, якщо її вимкнули. Після повторних невдач з’являється сповіщення.
- Це не захист доступу: стандартні елементи Home Assistant працюють далі. Без живлення чи зв’язку увімкнути розетку неможливо.

## Вартість

Ціна береться з картки (`price`, `0` приховує вартість), а якщо її не задано, то з панелі «Енергія»: фіксована ціна або датчик ціни.

## Розробка

Тести: `python -m unittest discover -s tests -v`. Картка написана чистим JavaScript без збирання й лежить у `custom_components/plug_manager/frontend/`.

## Ліцензія

MIT, див. [LICENSE](LICENSE). Зміни: [CHANGELOG.md](CHANGELOG.md).
