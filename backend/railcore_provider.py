"""RailCore live-data provider (independent API, not official IRCTC data).

Reads RAILCORE_API_KEY from the environment. When the key is missing or the
call fails, returns an honest UNAVAILABLE result — never invented data.
Every figure is labelled with source and fetch time, per RailCore terms
(live data may be cached up to 24h when shown with fetch time).
"""
from __future__ import annotations

import os
from datetime import datetime, timezone

BASE_URL = "https://ir.railcore.tech"


def _unavailable(reason: str) -> dict:
    return {
        "status": "UNAVAILABLE",
        "source": "railcore",
        "official": False,
        "reason": reason,
        "note": (
            "Live data is unavailable right now. RailCore is an independent "
            "source, not official IRCTC data — verify critical details on IRCTC."
        ),
    }


def live_train_status(train_number: str, date: str | None = None) -> dict:
    train = (train_number or "").strip()
    if not train.isdigit() or not (4 <= len(train) <= 6):
        return _unavailable("invalid train number")
    key = os.environ.get("RAILCORE_API_KEY", "").strip()
    if not key:
        return _unavailable("RAILCORE_API_KEY is not configured")
    try:
        import httpx

        params = {"date": date} if date else {}
        resp = httpx.get(
            f"{BASE_URL}/v1/trains/{train}/live",
            params=params,
            headers={
                "X-RailCore-Key": key,
                "User-Agent": "SmartTicketAI/1.0 (+https://smart-ticket-genius.lovable.app)",
                "Accept": "application/json",
            },
            timeout=15,
        )
        if resp.status_code != 200:
            return _unavailable(f"RailCore returned HTTP {resp.status_code}")
        payload = resp.json()
        data = payload.get("data") or {}
        return {
            "status": "OK",
            "source": "railcore",
            "official": False,
            "fetched_at": datetime.now(timezone.utc).isoformat(),
            "train_number": data.get("train_number"),
            "train_name": data.get("train_name"),
            "journey_date": data.get("journey_date"),
            "running_status": data.get("status"),
            "status_text": data.get("status_text"),
            "current_station_code": data.get("current_station_code"),
            "current_station_name": data.get("current_station_name"),
            "next_station_code": data.get("next_station_code"),
            "eta_destination_at": data.get("eta_destination_at"),
            "note": (
                "Independent live data from RailCore, not official IRCTC data. "
                "Verify critical details on IRCTC/NTES."
            ),
        }
    except Exception as exc:  # network, JSON, etc. — honest unavailable
        return _unavailable(f"RailCore request failed: {type(exc).__name__}")
