"""Connection Risk v0 — scheduled-buffer assessment for a train change.

Pure functions, no I/O, no live data. This module never invents a delay,
an ETA, or an alternative train:

- With a caller-supplied live ETA for the first train, the buffer is
  computed against that ETA (``basis: "live_eta"``).
- Without one, the buffer is timetable arithmetic only
  (``basis: "timetable"``) and the live risk is reported UNAVAILABLE,
  because a scheduled buffer says nothing about today's delay.
- Missing/invalid inputs return UNAVAILABLE with a reason. Nothing is
  guessed.

Accepted input keys (all optional except the two times):
    first_arrival / scheduled_arrival / arrival_time
        ISO datetime, or "HH:MM" with arrival_day_offset (default 0).
    onward_departure / departure_time
        ISO datetime, or "HH:MM" with departure_day_offset (default 0).
    live_eta / first_train_live_eta
        Optional ISO datetime or "HH:MM" (+ live_eta_day_offset).
    same_station (bool), or arrival_station / departure_station codes.
    required_transfer_minutes (override; default 30 same station,
        90 different stations).
    connection_station, final_destination — used only for the rescue hint.
"""
from __future__ import annotations

from datetime import datetime, timedelta
from typing import Any

DEFAULT_SAME_STATION_MINUTES = 30
DEFAULT_DIFFERENT_STATION_MINUTES = 90

# A fixed anchor date so "HH:MM + day_offset" arithmetic is well defined.
_ANCHOR = datetime(2000, 1, 1)


def _first(payload: dict, *keys: str) -> Any:
    for key in keys:
        value = payload.get(key)
        if value is not None and value != "":
            return value
    return None


def _parse_time(value: Any, day_offset: Any = 0) -> datetime | None:
    """Parse an ISO datetime or HH:MM (+day_offset). None if unparseable."""
    if value is None:
        return None
    if isinstance(value, datetime):
        return value.replace(tzinfo=None)
    text = str(value).strip()
    if not text:
        return None
    # ISO datetime, e.g. 2026-12-25T14:30 or with seconds / offset.
    if "T" in text or (" " in text and "-" in text):
        try:
            parsed = datetime.fromisoformat(text.replace("Z", "+00:00"))
            return parsed.replace(tzinfo=None)
        except ValueError:
            return None
    # HH:MM[:SS] clock time relative to the anchor date.
    parts = text.split(":")
    if len(parts) in (2, 3):
        try:
            hour, minute = int(parts[0]), int(parts[1])
            second = int(parts[2]) if len(parts) == 3 else 0
            offset = int(day_offset or 0)
        except (TypeError, ValueError):
            return None
        if not (0 <= hour <= 23 and 0 <= minute <= 59 and 0 <= second <= 59):
            return None
        return _ANCHOR + timedelta(days=offset, hours=hour, minutes=minute, seconds=second)
    return None


def _unavailable(reason: str, required: int | None = None) -> dict:
    return {
        "status": "UNAVAILABLE",
        "live_risk_status": "UNAVAILABLE",
        "basis": "unavailable",
        "buffer_minutes": None,
        "required_transfer_minutes": required,
        "reason": reason,
        "note": (
            "Connection risk cannot be assessed from the information given. "
            "No live train position/ETA is connected, so live risk is UNAVAILABLE."
        ),
        "rescue_hint": None,
    }


def assess_connection(payload: dict | None) -> dict:
    """Assess a single train change. See module docstring for inputs."""
    if not isinstance(payload, dict) or not payload:
        return _unavailable("No connection details were provided.")

    # --- required transfer time -------------------------------------------
    same_station = payload.get("same_station")
    arrival_station = _first(payload, "arrival_station", "connection_station")
    departure_station = _first(payload, "departure_station", "onward_station")
    station_assumption = None
    if same_station is None:
        if arrival_station and departure_station:
            same_station = (
                str(arrival_station).strip().upper()
                == str(departure_station).strip().upper()
            )
        else:
            same_station = True
            station_assumption = (
                "Station change not specified; assumed the onward train "
                "departs from the same station."
            )

    required_raw = payload.get("required_transfer_minutes")
    if required_raw is not None:
        try:
            required = int(required_raw)
            if required < 0:
                raise ValueError
        except (TypeError, ValueError):
            return _unavailable("required_transfer_minutes must be a non-negative number.")
    else:
        required = (
            DEFAULT_SAME_STATION_MINUTES
            if same_station
            else DEFAULT_DIFFERENT_STATION_MINUTES
        )

    # --- times --------------------------------------------------------------
    scheduled_arrival = _parse_time(
        _first(payload, "first_arrival", "scheduled_arrival", "arrival_time"),
        payload.get("arrival_day_offset", 0),
    )
    onward_departure = _parse_time(
        _first(payload, "onward_departure", "departure_time"),
        payload.get("departure_day_offset", 0),
    )
    if scheduled_arrival is None or onward_departure is None:
        missing = []
        if scheduled_arrival is None:
            missing.append("first train scheduled arrival")
        if onward_departure is None:
            missing.append("onward train departure")
        return _unavailable(
            "Missing or invalid: " + " and ".join(missing) + ".", required
        )

    live_eta_raw = _first(payload, "live_eta", "first_train_live_eta")
    live_eta = None
    if live_eta_raw is not None:
        live_eta = _parse_time(live_eta_raw, payload.get("live_eta_day_offset", 0))
        if live_eta is None:
            return _unavailable("live_eta was provided but could not be parsed.", required)

    effective_arrival = live_eta or scheduled_arrival
    basis = "live_eta" if live_eta else "timetable"
    buffer_minutes = int(round((onward_departure - effective_arrival).total_seconds() / 60))

    if buffer_minutes < 0:
        status = "LIKELY_MISSED"
    elif buffer_minutes < required:
        status = "AT_RISK"
    else:
        status = "SAFE"

    if basis == "live_eta":
        live_risk_status = status
        note = (
            "Buffer computed against the live ETA supplied by the caller. "
            "Smart Ticket AI has no live train feed of its own, so the ETA "
            "is only as reliable as its source."
        )
    else:
        live_risk_status = "UNAVAILABLE"
        note = (
            "Scheduled-buffer assessment only: this compares timetable times "
            "and does not know whether the first train is running late today. "
            "Live connection risk is UNAVAILABLE without a live ETA."
        )
    if station_assumption:
        note = f"{note} {station_assumption}"

    rescue_hint = None
    if status in ("AT_RISK", "LIKELY_MISSED"):
        rescue_hint = {
            "action": "check_alternative_onward_options",
            "from_station": (
                str(departure_station).strip().upper() if departure_station else None
            ),
            "to_station": (
                str(payload["final_destination"]).strip()
                if payload.get("final_destination")
                else None
            ),
            "via": "POST /smart-search",
            "note": (
                "Check later onward trains from the connection station with "
                "Smart Search before deciding. Do not leave the first train "
                "early based on this assessment alone — no verified live "
                "alternative has been checked yet."
            ),
        }

    return {
        "status": status,
        "live_risk_status": live_risk_status,
        "basis": basis,
        "buffer_minutes": buffer_minutes,
        "required_transfer_minutes": required,
        "same_station": bool(same_station),
        "scheduled_arrival": scheduled_arrival.isoformat(),
        "effective_arrival": effective_arrival.isoformat(),
        "onward_departure": onward_departure.isoformat(),
        "note": note,
        "rescue_hint": rescue_hint,
    }
