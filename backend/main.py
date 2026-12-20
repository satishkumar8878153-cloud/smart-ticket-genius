"""Smart Ticket AI backend — in-repo FastAPI app.

One canonical search engine: every search-shaped endpoint (/smart-search,
/route-search, /chat) runs backend/smart_search.run_smart_search over the
timetable database. Nothing here invents trains, seat availability, fares,
or confirmation percentages; live railway data is not connected and the
responses say so.

Run locally:  uvicorn main:app --reload   (from backend/)
"""
from __future__ import annotations

import logging
import os
import sys

# Allow both `uvicorn main:app` (cwd=backend/) and `uvicorn backend.main:app`
# (cwd=repo root) — sibling modules use plain imports (db, smart_search, …).
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware

log = logging.getLogger("smart-ticket-ai")

app = FastAPI(title="Smart Ticket AI", version="1.0.0")

# Public timetable API, no cookies/credentials: permissive CORS is fine.
# Restrict in production via ALLOWED_ORIGINS="https://example.com,https://…".
_allowed = os.environ.get("ALLOWED_ORIGINS", "").strip()
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in _allowed.split(",") if o.strip()] or ["*"],
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization"],
)

_DB_UNAVAILABLE = (
    "Timetable database is unavailable right now. "
    "No results were generated — please try again shortly."
)


def _db_configured() -> bool:
    return bool(os.environ.get("SUPABASE_URL") and os.environ.get("SUPABASE_KEY"))


@app.get("/health")
def health() -> dict:
    return {
        "status": "ok",
        "service": "smart-ticket-ai",
        "engine": "smart-search",
        "timetable_db_configured": _db_configured(),
        "live_data": (
            "railcore-live-status"
            if os.environ.get("RAILCORE_API_KEY")
            else "unavailable"
        ),
        "note": (
            "Timetable search, plus live running status via RailCore "
            "(independent source, not official IRCTC data) when configured. "
            "Seat enquiries require provider access. No booking or PNR service."
        ),
    }


@app.get("/stations/resolve")
def stations_resolve(q: str = Query(default=""), limit: int = Query(default=6)) -> dict:
    query = (q or "").strip()
    if not query:
        return {"matches": []}
    limit = max(1, min(int(limit or 6), 20))
    try:
        from db import fetch_stations

        rows = fetch_stations(query, limit=limit)
    except Exception as exc:
        log.warning("stations/resolve failed: %s", exc)
        raise HTTPException(status_code=503, detail=_DB_UNAVAILABLE) from exc
    matches = [
        {
            "code": str(r.get("code") or "").strip().upper(),
            "name": r.get("name"),
            "city": r.get("city"),
        }
        for r in rows or []
        if str(r.get("code") or "").strip()
    ]
    return {"matches": matches[:limit]}


def _run_search(source: str, destination: str, journey_date, class_code) -> dict:
    try:
        from smart_search import run_smart_search

        return run_smart_search(source, destination, journey_date, class_code or "SL")
    except HTTPException:
        raise
    except Exception as exc:
        log.warning("smart-search failed: %s", exc)
        raise HTTPException(status_code=503, detail=_DB_UNAVAILABLE) from exc


def _search_params(payload: dict) -> tuple[str, str, str | None, str]:
    source = str(payload.get("from") or payload.get("source") or "").strip()
    destination = str(payload.get("to") or payload.get("destination") or "").strip()
    journey_date = (
        str(payload.get("journey_date") or payload.get("date") or "").strip() or None
    )
    class_code = (
        str(payload.get("class_code") or payload.get("travelClass") or "SL").strip()
        or "SL"
    )
    if not source or not destination:
        raise HTTPException(
            status_code=400, detail="from/source and to/destination are required"
        )
    return source, destination, journey_date, class_code


@app.post("/smart-search")
def smart_search(payload: dict) -> dict:
    source, destination, journey_date, class_code = _search_params(payload or {})
    return _run_search(source, destination, journey_date, class_code)


def normalize_route_response(raw: dict) -> dict:
    """Normalize canonical smart-search output to the frontend route shape
    (mirrors normalizeSmartSearch in src/lib/api.ts)."""
    direct = list(raw.get("direct_options") or [])
    alternatives = list(raw.get("alternative_options") or [])

    def tag(train: dict) -> dict:
        category = train.get("category") or "direct"
        return {
            **train,
            "category": category,
            "has_nearby": category != "direct",
        }

    direct_tagged = [tag(t) for t in direct]
    alt_tagged = [tag(t) for t in alternatives]

    recommendation = None
    rec = raw.get("recommendation") or {}
    if rec.get("train_number") or rec.get("why"):
        recommendation = {
            "train_number": rec.get("train_number"),
            "train_name": rec.get("train_name"),
            "board": rec.get("board"),
            "alight": rec.get("alight"),
            "duration_minutes": rec.get("duration_minutes"),
            "score": rec.get("score"),
            "reason": rec.get("why"),
            "why": rec.get("why"),
            "category": rec.get("category"),
            "label": rec.get("label") or "Best timetable option",
            "requested_class": rec.get("requested_class"),
        }

    request = raw.get("request") or {}
    resolved = raw.get("resolved") or {}
    return {
        "source_query": request.get("from")
        or (resolved.get("origin") or {}).get("query"),
        "destination_query": request.get("to")
        or (resolved.get("destination") or {}).get("query"),
        "trains": direct_tagged + alt_tagged,
        "direct_trains": direct_tagged,
        "nearby_options": alt_tagged,
        "recommendation": recommendation,
        "suggestions": raw.get("suggestions"),
        "search_summary": raw.get("search_summary"),
        "resolved": raw.get("resolved"),
        "engine": "smart-search",
    }


@app.post("/route-search")
def route_search(payload: dict) -> dict:
    """Legacy path, canonical engine: same run_smart_search as /smart-search,
    returned in the normalized route shape the frontend expects."""
    source, destination, journey_date, class_code = _search_params(payload or {})
    return normalize_route_response(
        _run_search(source, destination, journey_date, class_code)
    )


def _chat_reply(route: dict, source: str, destination: str) -> str:
    direct = route.get("direct_trains") or []
    nearby = route.get("nearby_options") or []
    show = (direct or nearby)[:5]
    if not show:
        return (
            f"No timetable trains found for {source} → {destination}. "
            "Try a nearby city or a different date.\n\n"
            "Timetable only — live seat availability is not connected."
        )
    label = "Direct trains" if direct else "Nearby-station alternatives"
    lines = [
        f"{label}: {len(direct or nearby)} found (showing top {len(show)}) "
        f"for {source} → {destination}."
    ]
    for train in show:
        board = train.get("board") or {}
        alight = train.get("alight") or {}
        duration = train.get("duration_minutes")
        hm = f"{duration // 60}h {duration % 60}m" if duration is not None else "duration unknown"
        title = f"{train.get('train_number') or '?'} {train.get('train_name') or ''}".strip()
        lines.append(
            f"• {title}: {board.get('code') or '?'} {board.get('departure') or '?'}"
            f" → {alight.get('code') or '?'} {alight.get('arrival') or '?'} ({hm})"
        )
        if train.get("why"):
            lines.append(f"  Why: {train['why']}")
    lines.append(
        "\nTimetable only — operating day and live seat availability are not "
        "verified. Please confirm on official IRCTC before booking."
    )
    return "\n".join(lines)


@app.post("/chat")
def chat(payload: dict) -> dict:
    message = str((payload or {}).get("message") or "").strip()
    if not message:
        raise HTTPException(status_code=400, detail="message is required")

    intent = None
    try:
        from chat import has_gemini_key, parse_intent, parse_intent_regex

        if has_gemini_key():
            try:
                intent = parse_intent(message)
            except Exception as exc:  # LLM is intent-only; regex is the floor
                log.warning("chat | Gemini intent parse failed, using regex: %s", exc)
        if not intent or not intent.get("source") or not intent.get("destination"):
            intent = parse_intent_regex(message) or intent
    except Exception as exc:
        log.warning("chat | intent parsing unavailable: %s", exc)

    source = str((intent or {}).get("source") or "").strip()
    destination = str((intent or {}).get("destination") or "").strip()
    if not source or not destination:
        return {
            "reply": (
                "Tell me your journey like 'Patna to Mumbai tomorrow in 3A' "
                "and I'll check the timetable, including nearby boarding "
                "stations. Live seat availability is not connected yet."
            ),
            "route": None,
            "result": None,
        }

    route = normalize_route_response(
        _run_search(
            source,
            destination,
            (intent or {}).get("date"),
            (intent or {}).get("travelClass") or "SL",
        )
    )
    return {"reply": _chat_reply(route, source, destination), "route": route, "result": route}


@app.get("/live-status")
def live_status(train: str = Query(default=""), date: str = Query(default="")) -> dict:
    from railcore_provider import live_train_status

    return live_train_status(train, date.strip() or None)


@app.post("/connection-risk")
def connection_risk(payload: dict) -> dict:
    from connection_risk import assess_connection

    return assess_connection(payload or {})


@app.post("/seat-check")
def seat_check(payload: dict):
    from fastapi.responses import JSONResponse
    from seat_check import check
    return JSONResponse(check(payload), headers={"Cache-Control": "no-store"})


@app.get("/my-trips")
def my_trips() -> dict:
    # Deliberately returns nothing: saved trips need per-user sign-in, which
    # is not wired yet. Returning booking/PNR rows without auth would leak
    # other passengers' data, so this stays empty until auth exists.
    return {
        "trips": [],
        "status": "unavailable",
        "note": (
            "Saved trips need sign-in, which isn't wired up yet, so no trips "
            "can be shown. Nothing is being hidden from you — there is no "
            "account to load trips from."
        ),
    }


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=int(os.environ.get("PORT", "8000")))
