"""Smart Search honesty invariants that need no database.

Empty/same-station requests must return an honest empty result (never
invented trains) without touching the DB. If FastAPI is installed, also
pin the /my-trips no-leak contract and /health honesty.
"""
import importlib.util
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from smart_search import run_smart_search  # noqa: E402


class TestSmartSearchHonesty(unittest.TestCase):
    def test_empty_source(self):
        r = run_smart_search("", "Mumbai")
        self.assertEqual(r["direct_options"], [])
        self.assertEqual(r["alternative_options"], [])
        self.assertIsNone(r["recommendation"])
        self.assertIn("error", r["search_summary"])

    def test_empty_destination(self):
        r = run_smart_search("Patna", "  ")
        self.assertEqual(r["direct_options"], [])
        self.assertIsNone(r["recommendation"])

    def test_same_origin_destination(self):
        r = run_smart_search("Patna", "patna")
        self.assertEqual(r["direct_options"], [])
        self.assertEqual(r["alternative_options"], [])
        self.assertIn("differ", r["search_summary"]["error"])


@unittest.skipUnless(
    importlib.util.find_spec("fastapi"), "fastapi not installed (stdlib-only run)"
)
class TestApiHonesty(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        # Ensure no DB/Gemini env leaks into these contract tests.
        for key in ("SUPABASE_URL", "SUPABASE_KEY", "GEMINI_API_KEY"):
            os.environ.pop(key, None)
        from fastapi.testclient import TestClient

        import main

        cls.client = TestClient(main.app)

    def test_health_honest(self):
        r = self.client.get("/health")
        self.assertEqual(r.status_code, 200)
        body = r.json()
        self.assertEqual(body["status"], "ok")
        self.assertEqual(body["live_data"], "unavailable")

    def test_my_trips_never_leaks(self):
        r = self.client.get("/my-trips")
        self.assertEqual(r.status_code, 200)
        body = r.json()
        self.assertEqual(body["trips"], [])
        self.assertEqual(body["status"], "unavailable")
        self.assertIn("sign-in", body["note"])

    def test_connection_risk_endpoint(self):
        r = self.client.post(
            "/connection-risk",
            json={"first_arrival": "10:00", "onward_departure": "10:20"},
        )
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()["status"], "AT_RISK")

    def test_smart_search_missing_params_400(self):
        r = self.client.post("/smart-search", json={"from": "Patna"})
        self.assertEqual(r.status_code, 400)

    def test_smart_search_db_down_503_not_fake(self):
        r = self.client.post(
            "/smart-search", json={"from": "Patna", "to": "Mumbai"}
        )
        self.assertEqual(r.status_code, 503)
        self.assertNotIn("direct_options", r.json())

    def test_chat_unparseable_asks_clarification(self):
        r = self.client.post("/chat", json={"message": "hello there"})
        self.assertEqual(r.status_code, 200)
        body = r.json()
        self.assertIsNone(body["route"])
        self.assertIn("Patna to Mumbai", body["reply"])


if __name__ == "__main__":
    unittest.main()
