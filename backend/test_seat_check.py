from datetime import datetime, timezone, timedelta
from unittest import TestCase
from seat_check import normalize


class SeatTest(TestCase):
    def test_validation(self):
        now = datetime.now(timezone.utc)
        q = {"train_number":"12309","from":"PNBE","to":"NDLS","date":"2027-01-02","class":"3A","quota":"GN"}
        item = dict(class_code="3A", status="AVAILABLE", available_count=4, last_updated_at=now.isoformat())
        d = dict(train_number="12309",from_station_code="PNBE",to_station_code="NDLS",
                 journey_date=q["date"],quota="GN",classes=[item])
        def read():
            return normalize(q,dict(success=True,data=d),now)
        self.assertEqual(read()["count"],4)
        for k in list(q):
            original = q[k]
            q[k] = "OTHER"
            self.assertEqual(read()["status"],"UNVERIFIED")
            q[k] = original
        for status, field in [("RAC","rac_count"),("WAITLIST","waitlist_count")]:
            item.update(status=status, **{field:7})
            self.assertEqual(read()["count"],7)
        item.update(status="AVAILABLE",available_count=0)
        self.assertEqual(read()["status"],"UNVERIFIED")
        item["available_count"] = 2
        for age in [121,-15]:
            item["last_updated_at"] = (now - timedelta(seconds=age)).isoformat()
            self.assertEqual(read()["status"],"UNVERIFIED")
