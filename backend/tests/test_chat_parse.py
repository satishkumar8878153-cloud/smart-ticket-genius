"""Regex intent fallback: parses journeys, never invents stations."""
import os
import sys
import unittest
from datetime import date, timedelta

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from chat import parse_intent_regex  # noqa: E402


class TestParseIntentRegex(unittest.TestCase):
    def test_simple_to(self):
        r = parse_intent_regex("Patna to Mumbai")
        self.assertEqual(r["source"], "Patna")
        self.assertEqual(r["destination"], "Mumbai")
        self.assertIsNone(r["date"])
        self.assertIsNone(r["travelClass"])

    def test_hinglish_se_kal_class(self):
        r = parse_intent_regex("Bhagalpur se Patna kal 3A")
        self.assertEqual(r["source"], "Bhagalpur")
        self.assertEqual(r["destination"], "Patna")
        self.assertEqual(r["date"], (date.today() + timedelta(days=1)).isoformat())
        self.assertEqual(r["travelClass"], "3A")

    def test_tomorrow_and_sleeper(self):
        r = parse_intent_regex("Delhi to Mumbai tomorrow in sleeper")
        self.assertEqual(r["source"], "Delhi")
        self.assertEqual(r["destination"], "Mumbai")
        self.assertEqual(r["travelClass"], "SL")
        self.assertEqual(r["date"], (date.today() + timedelta(days=1)).isoformat())

    def test_from_prefix_and_jana_hai(self):
        r = parse_intent_regex("from Patna to Mumbai jana hai")
        self.assertEqual(r["source"], "Patna")
        self.assertEqual(r["destination"], "Mumbai")

    def test_arrow_and_iso_date(self):
        r = parse_intent_regex("Gaya -> Delhi 2026-12-25")
        self.assertEqual(r["source"], "Gaya")
        self.assertEqual(r["destination"], "Delhi")
        self.assertEqual(r["date"], "2026-12-25")

    def test_no_pair_returns_none(self):
        self.assertIsNone(parse_intent_regex("hello, how are you?"))
        self.assertIsNone(parse_intent_regex(""))
        self.assertIsNone(parse_intent_regex("Patna"))

    def test_same_place_returns_none(self):
        self.assertIsNone(parse_intent_regex("Patna to Patna"))


if __name__ == "__main__":
    unittest.main()
