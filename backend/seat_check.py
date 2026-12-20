"""On-demand enquiries only. Never infer seats from the timetable."""
import os
import re
import time
import threading
from datetime import date, datetime, timezone, timedelta
import httpx

_lock = threading.Lock()
_next = 0.0
IST = timezone(timedelta(hours=5, minutes=30))


def check(q):
    global _next
    unavailable = {"status": "UNVERIFIED"}
    fields = ("train_number", "from", "to", "date", "class", "quota")
    if not all(isinstance(q.get(k), str) for k in fields):
        return unavailable
    params = {k: q[k].strip().upper() for k in fields}
    try:
        if (not re.fullmatch("[0-9]{4,6}", params["train_number"])
                or not all(re.fullmatch("[A-Z]{1,5}", params[k]) for k in ("from", "to"))
                or params["from"] == params["to"]
                or params["class"] not in ("SL","3A","2A","1A","CC","EC","2S","3E")
                or params["quota"] not in ("GN","TQ","LD","SS")
                or date.fromisoformat(params["date"]) < datetime.now(IST).date()):
            return unavailable
        key = os.getenv("RAILCORE_API_KEY", "").strip()
        if not key:
            return unavailable
        with _lock:
            if time.monotonic() < _next:
                return {"status": "RETRY"}
            _next = time.monotonic() + 6
        r = httpx.get("https://ir.railcore.tech/v1/availability/seats",
                      params=params, headers={"X-RailCore-Key": key}, timeout=15)
        if r.status_code in (401, 402, 403, 429):
            with _lock:
                _next = time.monotonic() + (60 if r.status_code == 429 else 3600)
            return {"status": "ACCESS_UNAVAILABLE"}
        if r.status_code != 200:
            return unavailable
        return normalize(params, r.json(), datetime.now(timezone.utc))
    except (ValueError, TypeError, KeyError, AttributeError, httpx.HTTPError, OverflowError):
        return unavailable


def normalize(q, body, now):
    fail = {"status": "UNVERIFIED"}
    d = body.get("data") or {}
    if body.get("success") is not True or any(d.get(field) != q[param] for field, param in [
        ("train_number","train_number"), ("from_station_code","from"), ("to_station_code","to"),
        ("journey_date","date"), ("quota","quota")]):
        return fail
    items = [x for x in d["classes"] if x["class_code"] == q["class"]]
    if len(items) != 1 or not items[0].get("last_updated_at"):
        return fail
    item = items[0]
    stamp = datetime.fromisoformat(item["last_updated_at"].replace("Z","+00:00"))
    if not stamp.tzinfo or not 0 <= (now - stamp).total_seconds() <= 120:
        return fail
    status = item.get("status")
    counts = {"AVAILABLE":"available_count", "RAC":"rac_count", "WAITLIST":"waitlist_count"}
    if status not in (*counts,"REGRET","NOT_AVAILABLE","TRAIN_CANCELLED","TRAIN_DEPARTED"):
        return fail
    n = item.get(counts[status]) if status in counts else None
    if n is not None and (type(n) is not int or n <= 0):
        return fail
    return {"status":status, "count":n, "as_of":stamp.astimezone(IST).isoformat(),
            "source":"RailCore", "official":False}
