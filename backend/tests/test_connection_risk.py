"""Connection Risk v0: states, UNAVAILABLE honesty, rescue hint."""
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from connection_risk import assess_connection  # noqa: E402


class TestConnectionRisk(unittest.TestCase):
    def test_safe_timetable_buffer_live_unavailable(self):
        r = assess_connection(
            {"first_arrival": "10:00", "onward_departure": "12:00", "same_station": True}
        )
        self.assertEqual(r["status"], "SAFE")
        self.assertEqual(r["buffer_minutes"], 120)
        self.assertEqual(r["required_transfer_minutes"], 30)
        self.assertEqual(r["basis"], "timetable")
        # Scheduled buffer must never pose as live knowledge.
        self.assertEqual(r["live_risk_status"], "UNAVAILABLE")
        self.assertIn("UNAVAILABLE", r["note"])
        self.assertIsNone(r["rescue_hint"])

    def test_at_risk_same_station(self):
        r = assess_connection(
            {"first_arrival": "10:00", "onward_departure": "10:20", "same_station": True}
        )
        self.assertEqual(r["status"], "AT_RISK")
        self.assertEqual(r["buffer_minutes"], 20)
        self.assertIsNotNone(r["rescue_hint"])
        self.assertEqual(r["rescue_hint"]["via"], "POST /smart-search")

    def test_likely_missed_negative_buffer(self):
        r = assess_connection(
            {"first_arrival": "10:30", "onward_departure": "10:00", "same_station": True}
        )
        self.assertEqual(r["status"], "LIKELY_MISSED")
        self.assertEqual(r["buffer_minutes"], -30)
        self.assertIsNotNone(r["rescue_hint"])

    def test_different_station_needs_90_by_default(self):
        r = assess_connection(
            {
                "first_arrival": "10:00",
                "onward_departure": "11:00",
                "arrival_station": "PNBE",
                "departure_station": "DNR",
            }
        )
        self.assertEqual(r["required_transfer_minutes"], 90)
        self.assertFalse(r["same_station"])
        self.assertEqual(r["status"], "AT_RISK")

    def test_required_override(self):
        r = assess_connection(
            {
                "first_arrival": "10:00",
                "onward_departure": "10:20",
                "same_station": True,
                "required_transfer_minutes": 15,
            }
        )
        self.assertEqual(r["status"], "SAFE")
        self.assertEqual(r["required_transfer_minutes"], 15)

    def test_overnight_with_day_offset(self):
        r = assess_connection(
            {
                "first_arrival": "23:40",
                "onward_departure": "01:10",
                "departure_day_offset": 1,
                "same_station": True,
            }
        )
        self.assertEqual(r["buffer_minutes"], 90)
        self.assertEqual(r["status"], "SAFE")

    def test_iso_datetimes(self):
        r = assess_connection(
            {
                "first_arrival": "2026-12-25T14:00:00",
                "onward_departure": "2026-12-25T14:45:00",
                "same_station": True,
            }
        )
        self.assertEqual(r["buffer_minutes"], 45)
        self.assertEqual(r["status"], "SAFE")

    def test_live_eta_changes_basis_and_status(self):
        r = assess_connection(
            {
                "first_arrival": "10:00",
                "onward_departure": "11:00",
                "live_eta": "10:50",
                "same_station": True,
            }
        )
        self.assertEqual(r["basis"], "live_eta")
        self.assertEqual(r["buffer_minutes"], 10)
        self.assertEqual(r["status"], "AT_RISK")
        self.assertEqual(r["live_risk_status"], "AT_RISK")

    def test_missing_inputs_unavailable_never_guessed(self):
        for payload in ({}, None, {"first_arrival": "10:00"}, {"onward_departure": "11:00"}):
            r = assess_connection(payload)
            self.assertEqual(r["status"], "UNAVAILABLE")
            self.assertIsNone(r["buffer_minutes"])
            self.assertTrue(r["reason"])

    def test_invalid_times_unavailable(self):
        r = assess_connection(
            {"first_arrival": "25:99", "onward_departure": "11:00"}
        )
        self.assertEqual(r["status"], "UNAVAILABLE")
        r = assess_connection(
            {
                "first_arrival": "10:00",
                "onward_departure": "11:00",
                "live_eta": "soon-ish",
            }
        )
        self.assertEqual(r["status"], "UNAVAILABLE")

    def test_rescue_hint_carries_stations(self):
        r = assess_connection(
            {
                "first_arrival": "10:00",
                "onward_departure": "10:10",
                "arrival_station": "PNBE",
                "departure_station": "PNBE",
                "final_destination": "Mumbai",
            }
        )
        self.assertEqual(r["status"], "AT_RISK")
        self.assertEqual(r["rescue_hint"]["from_station"], "PNBE")
        self.assertEqual(r["rescue_hint"]["to_station"], "Mumbai")


if __name__ == "__main__":
    unittest.main()
