"""Unit tests for the Home Assistant independent logic of Plug Manager.

Run with:  python -m unittest discover -s tests -v
"""

from datetime import date, datetime, time, timedelta
import importlib.util
from pathlib import Path
import unittest

_PATH = Path(__file__).resolve().parents[1] / "custom_components" / "plug_manager" / "logic.py"
_SPEC = importlib.util.spec_from_file_location("plug_manager_logic", _PATH)
logic = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(logic)

ALL = [True] * 7
WEEKDAYS = [True, True, True, True, True, False, False]
MONDAY = date(2026, 11, 30)  # 30 Nov 2026 is a Monday


def schedule(slots, period=None, enabled=True):
    return logic.validate_schedule(
        {"enabled": enabled, "slots": slots, "period": period or {"enabled": False}}
    )


class ValidateScheduleTest(unittest.TestCase):
    def test_normalises(self):
        result = logic.validate_schedule({"slots": [{"on": "16:00", "off": "23:30"}]})
        self.assertEqual(result["slots"][0]["days"], ALL)
        self.assertTrue(result["enabled"])
        self.assertEqual(result["period"], {"enabled": False, "from": None, "to": None})

    def test_rejects_bad_input(self):
        bad = [
            "nope",
            {"slots": [{"on": "25:00"}]},
            {"slots": [{"on": "7:00"}]},
            {"slots": [{}]},
            {"slots": [{"on": "07:00", "days": [True] * 6}]},
            {"slots": [{"on": "07:00"}], "period": {"enabled": True, "from": "2026-12-01"}},
            {"slots": [{"on": "07:00"}], "period": {"enabled": True, "from": "x", "to": "y"}},
            {"slots": [{"on": "07:00"}] * (logic.MAX_SLOTS + 1)},
        ]
        for value in bad:
            with self.subTest(value=value), self.assertRaises(ValueError):
                logic.validate_schedule(value)

    def test_duplicate_slot_ids_are_made_unique(self):
        result = logic.validate_schedule({"slots": [{"id": "a", "on": "07:00"}, {"id": "a", "on": "08:00"}]})
        self.assertEqual(len({slot["id"] for slot in result["slots"]}), 2)


class ActionsTest(unittest.TestCase):
    def test_on_and_off(self):
        sched = schedule([{"on": "16:00", "off": "23:30", "days": ALL}])
        self.assertEqual(logic.actions_at(sched, MONDAY, "16:00"), ["on"])
        self.assertEqual(logic.actions_at(sched, MONDAY, "23:30"), ["off"])
        self.assertEqual(logic.actions_at(sched, MONDAY, "12:00"), [])

    def test_disabled(self):
        sched = schedule([{"on": "16:00", "off": "23:30"}], enabled=False)
        self.assertEqual(logic.actions_at(sched, MONDAY, "16:00"), [])

    def test_weekdays(self):
        sched = schedule([{"on": "07:00", "off": "08:00", "days": WEEKDAYS}])
        saturday = date(2026, 12, 5)
        self.assertEqual(logic.actions_at(sched, MONDAY, "07:00"), ["on"])
        self.assertEqual(logic.actions_at(sched, saturday, "07:00"), [])

    def test_overnight_off_belongs_to_previous_day(self):
        # On Friday 22:00, off at 01:00 -> the off happens on Saturday morning.
        friday_only = [False, False, False, False, True, False, False]
        sched = schedule([{"on": "22:00", "off": "01:00", "days": friday_only}])
        friday = date(2026, 12, 4)
        saturday = date(2026, 12, 5)
        self.assertEqual(logic.actions_at(sched, friday, "22:00"), ["on"])
        self.assertEqual(logic.actions_at(sched, friday, "01:00"), [])
        self.assertEqual(logic.actions_at(sched, saturday, "01:00"), ["off"])

    def test_period(self):
        period = {"enabled": True, "from": "2026-12-01", "to": "2027-01-06"}
        sched = schedule([{"on": "16:00", "off": "23:30"}], period)
        self.assertEqual(logic.actions_at(sched, MONDAY, "16:00"), [])
        self.assertEqual(logic.actions_at(sched, date(2026, 12, 24), "16:00"), ["on"])
        self.assertEqual(logic.actions_at(sched, date(2027, 1, 6), "23:30"), ["off"])
        self.assertEqual(logic.actions_at(sched, date(2027, 1, 7), "16:00"), [])

    def test_only_off_time(self):
        sched = schedule([{"off": "23:00"}])
        self.assertEqual(logic.actions_at(sched, MONDAY, "23:00"), ["off"])


class NextActionTest(unittest.TestCase):
    def test_next_today_and_tomorrow(self):
        sched = schedule([{"on": "16:00", "off": "23:30", "days": ALL}])
        self.assertEqual(
            logic.next_action(sched, datetime(2026, 11, 30, 15, 0)),
            {"at": "2026-11-30T16:00", "action": "on"},
        )
        self.assertEqual(
            logic.next_action(sched, datetime(2026, 11, 30, 17, 0)),
            {"at": "2026-11-30T23:30", "action": "off"},
        )
        self.assertEqual(
            logic.next_action(sched, datetime(2026, 11, 30, 23, 45)),
            {"at": "2026-12-01T16:00", "action": "on"},
        )

    def test_future_period(self):
        period = {"enabled": True, "from": "2026-12-20", "to": "2026-12-26"}
        sched = schedule([{"on": "16:00", "off": "23:30"}], period)
        self.assertEqual(
            logic.next_action(sched, datetime(2026, 11, 30, 12, 0)),
            {"at": "2026-12-20T16:00", "action": "on"},
        )
        self.assertIsNone(logic.next_action(sched, datetime(2026, 12, 27, 12, 0)))

    def test_overnight(self):
        friday_only = [False, False, False, False, True, False, False]
        sched = schedule([{"on": "22:00", "off": "01:00", "days": friday_only}])
        self.assertEqual(
            logic.next_action(sched, datetime(2026, 12, 4, 23, 0)),
            {"at": "2026-12-05T01:00", "action": "off"},
        )

    def test_empty(self):
        self.assertIsNone(logic.next_action(schedule([]), datetime(2026, 11, 30, 12, 0)))


class MissedActionTest(unittest.TestCase):
    def setUp(self):
        self.sched = schedule([{"on": "16:00", "off": "23:30", "days": ALL}])

    def test_latest_missed_action_wins(self):
        # Offline from 15:00 to 23:45: on and off were missed, off is the latest.
        self.assertEqual(
            logic.missed_action(self.sched, datetime(2026, 11, 30, 15, 0), datetime(2026, 11, 30, 23, 45)),
            "off",
        )
        # Offline from 15:00 to 17:00: only the on time was missed.
        self.assertEqual(
            logic.missed_action(self.sched, datetime(2026, 11, 30, 15, 0), datetime(2026, 11, 30, 17, 0)),
            "on",
        )

    def test_nothing_missed(self):
        self.assertIsNone(
            logic.missed_action(self.sched, datetime(2026, 11, 30, 16, 30), datetime(2026, 11, 30, 17, 0))
        )
        # An event exactly at "since" was already handled.
        self.assertIsNone(
            logic.missed_action(self.sched, datetime(2026, 11, 30, 16, 0), datetime(2026, 11, 30, 16, 10))
        )
        self.assertIsNone(
            logic.missed_action(schedule([], None), datetime(2026, 11, 30, 1, 0), datetime(2026, 11, 30, 23, 0))
        )
        disabled = schedule([{"on": "16:00", "off": "23:30"}], enabled=False)
        self.assertIsNone(
            logic.missed_action(disabled, datetime(2026, 11, 30, 15, 0), datetime(2026, 11, 30, 17, 0))
        )

    def test_across_midnight_and_days(self):
        friday_only = [False, False, False, False, True, False, False]
        sched = schedule([{"on": "22:00", "off": "01:00", "days": friday_only}])
        # Offline Friday 21:00 until Saturday 00:30: the on time was missed.
        self.assertEqual(logic.missed_action(sched, datetime(2026, 12, 4, 21, 0), datetime(2026, 12, 5, 0, 30)), "on")
        # Until Saturday 02:00: the overnight off time is the latest.
        self.assertEqual(logic.missed_action(sched, datetime(2026, 12, 4, 21, 0), datetime(2026, 12, 5, 2, 0)), "off")

    def test_lookback_is_limited(self):
        # Two weeks offline: only the last CATCH_UP_DAYS are looked at, still "off" at 23:30 yesterday.
        self.assertEqual(
            logic.missed_action(self.sched, datetime(2026, 11, 1, 0, 0), datetime(2026, 11, 30, 12, 0)),
            "off",
        )

    def test_same_minute_on_wins(self):
        sched = schedule([{"on": "08:00", "off": "12:00"}, {"on": "12:00", "off": "13:00"}])
        self.assertEqual(
            logic.missed_action(sched, datetime(2026, 11, 30, 11, 0), datetime(2026, 11, 30, 12, 30)),
            "on",
        )


def fake_sun(event, day):
    """Winter (Nov-Feb): sunrise 08:10, sunset 16:25. Otherwise summer: 05:05 / 21:40."""
    winter = day.month in (11, 12, 1, 2)
    if event == "sunrise":
        return time(8, 10) if winter else time(5, 5)
    return time(16, 25) if winter else time(21, 40)


SUMMER_MONDAY = date(2026, 6, 29)


class SunTimeTest(unittest.TestCase):
    def test_validation(self):
        for value in ("sunset", "sunrise", "sunset-00:30", "sunrise+01:15", "sunset+04:00"):
            self.assertTrue(logic.is_valid_time_value(value), value)
        for value in ("sundown", "sunset-0:30", "sunset+04:01", "sunset 00:30", "sunrise-00:60", 7):
            self.assertFalse(logic.is_valid_time_value(value), value)
        result = schedule([{"on": "sunset-00:30", "off": "sunrise"}])
        self.assertEqual(result["slots"][0]["on"], "sunset-00:30")

    def test_resolve(self):
        self.assertEqual(logic.resolve_time("sunset", MONDAY, fake_sun), time(16, 25))
        self.assertEqual(logic.resolve_time("sunset-00:30", MONDAY, fake_sun), time(15, 55))
        self.assertEqual(logic.resolve_time("sunrise+01:00", SUMMER_MONDAY, fake_sun), time(6, 5))
        self.assertEqual(logic.resolve_time("07:15", MONDAY, None), time(7, 15))
        # Without sun data (no resolver, polar night) a sun time is skipped.
        self.assertIsNone(logic.resolve_time("sunset", MONDAY, None))
        self.assertIsNone(logic.resolve_time("sunset", MONDAY, lambda event, day: None))
        # Offsets stay within the day.
        late = lambda event, day: time(23, 30)
        self.assertEqual(logic.resolve_time("sunset+01:00", MONDAY, late), time(23, 59))

    def test_overnight_rule(self):
        def slot(on, off):
            return {"on": on, "off": off}

        self.assertTrue(logic.is_overnight(slot("sunset", "sunrise")))
        self.assertTrue(logic.is_overnight(slot("sunset-00:30", "sunrise+00:30")))
        self.assertFalse(logic.is_overnight(slot("sunrise", "sunset")))
        self.assertTrue(logic.is_overnight(slot("sunset", "01:00")))
        self.assertFalse(logic.is_overnight(slot("sunset", "23:00")))
        self.assertTrue(logic.is_overnight(slot("22:00", "sunrise")))
        self.assertFalse(logic.is_overnight(slot("06:30", "sunrise")))
        self.assertFalse(logic.is_overnight(slot("sunrise", "09:00")))
        self.assertFalse(logic.is_overnight(slot("16:00", "sunset")))
        self.assertTrue(logic.is_overnight(slot("22:00", "01:00")))
        self.assertFalse(logic.is_overnight(slot("sunset", None)))

    def test_sunset_to_sunrise(self):
        sched = schedule([{"on": "sunset", "off": "sunrise", "days": WEEKDAYS}])
        friday = MONDAY + timedelta(days=4)
        saturday = friday + timedelta(days=1)
        self.assertEqual(logic.actions_at(sched, MONDAY, "16:25", fake_sun), ["on"])
        self.assertEqual(logic.actions_at(sched, MONDAY, "08:10", fake_sun), [])  # Sunday night is off
        self.assertEqual(logic.actions_at(sched, MONDAY + timedelta(days=1), "08:10", fake_sun), ["off"])
        self.assertEqual(logic.actions_at(sched, saturday, "08:10", fake_sun), ["off"])  # Friday night
        self.assertEqual(logic.actions_at(sched, saturday, "16:25", fake_sun), [])
        # Same slot in summer follows the summer sun.
        self.assertEqual(logic.actions_at(sched, SUMMER_MONDAY, "21:40", fake_sun), ["on"])
        self.assertEqual(logic.actions_at(sched, SUMMER_MONDAY + timedelta(days=1), "05:05", fake_sun), ["off"])

    def test_sun_offsets(self):
        sched = schedule([{"on": "sunset-00:30", "off": "23:00"}])
        self.assertEqual(logic.actions_at(sched, MONDAY, "15:55", fake_sun), ["on"])
        self.assertEqual(logic.actions_at(sched, MONDAY, "23:00", fake_sun), ["off"])

    def test_empty_window_is_skipped(self):
        # On at sunset, off at 21:00: in summer the sun sets after 21:00, so nothing switches.
        sched = schedule([{"on": "sunset", "off": "21:00"}])
        self.assertEqual(logic.actions_at(sched, SUMMER_MONDAY, "21:00", fake_sun), [])
        self.assertEqual(logic.actions_at(sched, SUMMER_MONDAY, "21:40", fake_sun), [])
        self.assertEqual(logic.actions_at(sched, MONDAY, "16:25", fake_sun), ["on"])
        # Morning light: 06:30 until sunrise only switches when the sun rises later.
        morning = schedule([{"on": "06:30", "off": "sunrise"}])
        self.assertEqual(logic.actions_at(morning, MONDAY, "06:30", fake_sun), ["on"])
        self.assertEqual(logic.actions_at(morning, MONDAY, "08:10", fake_sun), ["off"])
        self.assertEqual(logic.actions_at(morning, SUMMER_MONDAY, "06:30", fake_sun), [])

    def test_next_and_missed_with_sun(self):
        sched = schedule([{"on": "sunset", "off": "sunrise"}])
        self.assertEqual(
            logic.next_action(sched, datetime(2026, 11, 30, 12, 0), fake_sun),
            {"at": "2026-11-30T16:25", "action": "on"},
        )
        self.assertEqual(
            logic.next_action(sched, datetime(2026, 11, 30, 20, 0), fake_sun),
            {"at": "2026-12-01T08:10", "action": "off"},
        )
        self.assertEqual(
            logic.missed_action(sched, datetime(2026, 11, 30, 15, 0), datetime(2026, 11, 30, 17, 0), fake_sun),
            "on",
        )
        # Without sun data nothing is scheduled.
        self.assertIsNone(logic.next_action(sched, datetime(2026, 11, 30, 12, 0)))


class DiscoveryTest(unittest.TestCase):
    def test_candidates(self):
        self.assertTrue(logic.is_candidate("switch", "zha", False, None, "a4:c1-1"))
        self.assertTrue(logic.is_candidate("switch", "fritzbox", False, None, "08761 0137028"))
        self.assertTrue(logic.is_candidate("switch", "some_brand", False, "outlet", ""))
        self.assertFalse(logic.is_candidate("switch", "fritz", False, None, "internet_access"))
        self.assertFalse(logic.is_candidate("switch", "zha", True, None, "a4:c1-1-network_led"))
        self.assertFalse(logic.is_candidate("switch", "zha", False, None, "a4:c1-1-network_led"))
        self.assertFalse(logic.is_candidate("light", "zha", False, None, ""))

    def test_keep_candidate(self):
        # Plug ecosystems are always kept.
        self.assertTrue(logic.keep_candidate("zha", None, True, 4, False))
        self.assertTrue(logic.keep_candidate("fritzbox", None, False, 1, True))
        # Outlets are always kept.
        self.assertTrue(logic.keep_candidate("mqtt", "outlet", True, 4, False))
        # Zigbee2MQTT plug: single main switch with metering.
        self.assertTrue(logic.keep_candidate("mqtt", None, False, 1, True))
        # Single relay without metering but as main entity.
        self.assertTrue(logic.keep_candidate("esphome", None, False, 1, False))
        # Air conditioner modes, bridge settings, multi-switch ESPHome boards.
        self.assertFalse(logic.keep_candidate("mqtt", None, True, 8, True))
        self.assertFalse(logic.keep_candidate("mqtt", None, True, 1, False))
        self.assertFalse(logic.keep_candidate("esphome", None, True, 3, False))
        self.assertFalse(logic.keep_candidate("localtuya", None, True, 5, False))

    def test_classify(self):
        self.assertEqual(logic.classify("sensor", "power"), "power")
        self.assertEqual(logic.classify("sensor", "energy"), "energy")
        self.assertIsNone(logic.classify("sensor", "signal_strength"))
        self.assertEqual(logic.classify("select", None, "a4:c1-1-6-StartUpOnOff"), "restore")
        self.assertEqual(
            logic.classify("select", None, "0488-0003-MatterNodeDevice-1-MatterStartUpOnOff-6-16387"),
            "restore",
        )
        self.assertEqual(logic.classify("switch", None, "a4:c1-1-network_led"), "led")
        self.assertIsNone(logic.classify("select", None, "a4:c1-1-something"))

    def test_energy_priority(self):
        self.assertLess(
            logic.related_priority("energy", "x-2-1794-summation_received"),
            logic.related_priority("energy", "x-2-1794-summation_delivered"),
        )

    def test_assign_power_strip(self):
        ieee = "98:a3:16:ff:fe:7b:02:14"
        switches = {"s1": f"{ieee}-1", "s2": f"{ieee}-2", "s10": f"{ieee}-10"}
        others = {
            "p1": f"{ieee}-1-2820",
            "p2": f"{ieee}-2-2820",
            "e2": f"{ieee}-2-1794-summation_delivered",
            "p10": f"{ieee}-10-2820",
        }
        result = logic.assign_related(switches, others)
        self.assertEqual(result["s1"], ["p1"])
        self.assertEqual(sorted(result["s2"]), ["e2", "p2"])
        self.assertEqual(result["s10"], ["p10"])

    def test_assign_single_switch_gets_everything(self):
        result = logic.assign_related({"s": "08761 0137028"}, {"a": "08761 0137028_power", "b": "other"})
        self.assertEqual(sorted(result["s"]), ["a", "b"])

    def test_assign_matter_endpoints(self):
        base = "0488A535A13597AD-0000000000000003-MatterNodeDevice"
        switches = {"ep1": f"{base}-1-MatterPlug-6-0", "ep2": f"{base}-2-MatterPlug-6-0"}
        others = {"r1": f"{base}-1-MatterStartUpOnOff-6-16387", "r2": f"{base}-2-MatterStartUpOnOff-6-16387"}
        result = logic.assign_related(switches, others)
        self.assertEqual(result["ep1"], ["r1"])
        self.assertEqual(result["ep2"], ["r2"])

    def test_restore_options(self):
        self.assertEqual(
            logic.map_restore_options(["Off", "On", "Toggle", "PreviousValue"]),
            {"off": "Off", "on": "On", "toggle": "Toggle", "previous": "PreviousValue"},
        )
        self.assertEqual(
            logic.map_restore_options(["on", "off", "toggle", "previous"]),
            {"on": "on", "off": "off", "toggle": "toggle", "previous": "previous"},
        )
        self.assertEqual(logic.map_restore_options(["power_on", "unknown"]), {})


class CountdownTest(unittest.TestCase):
    """The one-off countdown timer: valid durations and safe loading of stored data."""

    def test_duration_limits(self):
        self.assertEqual(logic.validate_countdown_minutes(1), 1)
        self.assertEqual(logic.validate_countdown_minutes(90), 90)
        self.assertEqual(logic.validate_countdown_minutes(99 * 60 + 59), 99 * 60 + 59)
        for bad in (0, -5, 99 * 60 + 60, 1.5, "30", None, True):
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                logic.validate_countdown_minutes(bad)

    def test_defaults(self):
        self.assertEqual(logic.default_countdown(), {"minutes": 30, "end": None, "action": None, "due": False})
        self.assertEqual(logic.clean_countdown(None), logic.default_countdown())
        self.assertEqual(logic.clean_countdown("junk"), logic.default_countdown())

    def test_running_countdown_is_kept(self):
        raw = {"minutes": 90, "end": "2026-12-22T14:05:00+00:00", "action": "off", "due": True}
        self.assertEqual(logic.clean_countdown(raw), raw)

    def test_bad_stored_data_is_dropped(self):
        for raw in (
            {"minutes": 90, "end": "not a date", "action": "off"},
            {"minutes": 90, "end": "2026-12-22T14:05:00", "action": "off"},  # no time zone
            {"minutes": 90, "end": "2026-12-22T14:05:00+00:00", "action": "toggle"},
            {"minutes": 90, "end": 5, "action": "on"},
        ):
            with self.subTest(raw=raw):
                cleaned = logic.clean_countdown(raw)
                self.assertEqual((cleaned["end"], cleaned["action"], cleaned["due"]), (None, None, False))
                self.assertEqual(cleaned["minutes"], 90)

    def test_bad_minutes_fall_back_to_default(self):
        self.assertEqual(logic.clean_countdown({"minutes": 0})["minutes"], 30)
        self.assertEqual(logic.clean_countdown({"minutes": "x"})["minutes"], 30)


if __name__ == "__main__":
    unittest.main()
