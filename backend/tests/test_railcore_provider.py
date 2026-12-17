import os
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from railcore_provider import live_train_status


class RailcoreProviderHonesty(unittest.TestCase):
    def test_invalid_train_number_unavailable(self):
        result = live_train_status("abc")
        self.assertEqual(result["status"], "UNAVAILABLE")
        self.assertFalse(result["official"])

    def test_missing_key_unavailable_not_invented(self):
        with patch.dict(os.environ, {}, clear=True):
            result = live_train_status("12951", "2026-12-17")
        self.assertEqual(result["status"], "UNAVAILABLE")
        self.assertIn("not configured", result["reason"])


if __name__ == "__main__":
    unittest.main()
