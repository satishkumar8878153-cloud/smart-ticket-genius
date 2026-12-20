import unittest
from smart_search import _pair


class StopEvidenceTest(unittest.TestCase):
    def pair(self, board_arr=None, board_dep="19:48", end_arr="07:35", end_dep=None):
        stops = {
            "BTA": dict(stop_sequence=7, arrival_time=board_arr, departure_time=board_dep, day_offset=1),
            "NDLS": dict(stop_sequence=142, arrival_time=end_arr, departure_time=end_dep, day_offset=2),
        }
        return _pair("12309", stops, "BTA", "NDLS", {}, {})

    def test_ambiguous_pass_through(self):
        self.assertIsNone(self.pair(board_arr="19:48:00"))
        self.assertIsNone(self.pair(end_dep="07:35:00"))

    def test_missing_required_event(self):
        self.assertIsNone(self.pair(board_dep=None))
        self.assertIsNone(self.pair(end_arr=None))

    def test_terminals_and_halts(self):
        self.assertIsNotNone(self.pair())
        self.assertIsNotNone(self.pair(board_arr="19:46", end_dep="07:37"))
        self.assertIsNotNone(self.pair(board_arr="23:59", board_dep="00:01"))
