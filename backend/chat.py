"""Mission AI intent parsing.

The LLM (Gemini, when a key is configured) only extracts journey intent —
source, destination, date, class. It never generates trains, availability,
fares, or confirmation percentages; search results always come from the
canonical Smart Search engine. Without a key, a small regex parser handles
the common "X to Y" / "X se Y" shapes.
"""
from __future__ import annotations

import json
import os
import re
from datetime import date, timedelta

GEMINI_URL = (
    "https://generativelanguage.googleapis.com/v1beta/models/"
    "gemini-flash-lite-latest:generateContent"
)

_CLASS_CODES = {"SL", "3A", "2A", "1A", "CC", "EC", "2S"}


def _gemini_api_key() -> str:
    return os.environ.get("GEMINI_API_KEY", "").strip()


def has_gemini_key() -> bool:
    return bool(_gemini_api_key())


def _call_gemini(prompt: str) -> str:
    key = _gemini_api_key()
    if not key:
        raise RuntimeError("GEMINI_API_KEY is not set.")
    import httpx  # lazy: regex fallback must work without httpx installed

    resp = httpx.post(
        GEMINI_URL,
        # Key in a header, never in the URL (URLs leak into logs/proxies).
        headers={"x-goog-api-key": key},
        json={"contents": [{"parts": [{"text": prompt}]}]},
        timeout=20,
    )
    resp.raise_for_status()
    data = resp.json()
    return data["candidates"][0]["content"]["parts"][0]["text"]


def parse_intent(message: str) -> dict:
    """Gemini-backed intent extraction. Raises if no key / bad response."""
    today = date.today().isoformat()
    prompt = f"""Today's date is {today}.
Extract train search details from this message and return ONLY a JSON
object, no other text, no markdown fences.

Message: "{message}"

JSON keys required:
- source: station name or null
- destination: station name or null
- date: YYYY-MM-DD format (resolve words like "tomorrow" using today's
  date above) or null
- travelClass: one of "SL","3A","2A","1A","CC","EC" or null if not
  mentioned

Example output: {{"source": "Patna", "destination": "Mumbai",
"date": "{(date.today() + timedelta(days=1)).isoformat()}",
"travelClass": null}}"""

    raw = _call_gemini(prompt)
    cleaned = re.sub(r"^```json\s*|\s*```$", "", raw.strip())
    return json.loads(cleaned)


_TRAILING_PHRASES = re.compile(
    r"\s+(?:jana hai|jaana hai|jana|jaana|chahiye|please|plz|batao|dikhao|"
    r"train|trains|ticket|tickets|in|on)\s*$",
    re.IGNORECASE,
)
_LEADING_PHRASES = re.compile(
    r"^(?:please\s+)?(?:i want to go|i need to go|mujhe|mujhko|"
    r"trains?|train|from|show me|find|search)\s+",
    re.IGNORECASE,
)


def _clean_place(text: str) -> str:
    text = text.strip(" .,!?")
    text = _LEADING_PHRASES.sub("", text).strip(" .,!?")
    # Strip trailing filler repeatedly ("Mumbai jana hai please").
    while True:
        cleaned = _TRAILING_PHRASES.sub("", text).strip(" .,!?")
        if cleaned == text:
            return cleaned
        text = cleaned


def parse_intent_regex(message: str) -> dict | None:
    """Fallback intent parser for 'X to Y' / 'X se Y' style messages.

    Returns {source, destination, date, travelClass} or None when the
    message does not contain a recognisable origin → destination pair.
    Never guesses a station that is not in the message.
    """
    text = (message or "").strip()
    if not text:
        return None

    travel_class = None
    class_match = re.search(r"\b(SL|3A|2A|1A|CC|EC|2S|3AC|2AC|1AC|sleeper)\b", text, re.I)
    if class_match:
        token = class_match.group(1).upper()
        travel_class = {"3AC": "3A", "2AC": "2A", "1AC": "1A", "SLEEPER": "SL"}.get(
            token, token
        )
        if travel_class not in _CLASS_CODES:
            travel_class = None
        text = (text[: class_match.start()] + " " + text[class_match.end() :]).strip()

    journey_date = None
    lowered = text.lower()
    if "day after tomorrow" in lowered:
        journey_date = (date.today() + timedelta(days=2)).isoformat()
        text = re.sub(r"day after tomorrow", " ", text, flags=re.I)
    elif "tomorrow" in lowered or re.search(r"\bkal\b", lowered):
        # "kal" = tomorrow in Hinglish journey requests.
        journey_date = (date.today() + timedelta(days=1)).isoformat()
        text = re.sub(r"tomorrow|\bkal\b", " ", text, flags=re.I)
    elif "today" in lowered or re.search(r"\baaj\b", lowered):
        journey_date = date.today().isoformat()
        text = re.sub(r"today|\baaj\b", " ", text, flags=re.I)
    else:
        iso = re.search(r"\b(\d{4}-\d{2}-\d{2})\b", text)
        if iso:
            journey_date = iso.group(1)
            text = text.replace(iso.group(1), " ")

    text = re.sub(r"\s+", " ", text).strip()
    pair = re.match(r"^(.+?)\s+(?:to|se|→|->)\s+(.+)$", text, re.IGNORECASE)
    if not pair:
        return None
    source = _clean_place(pair.group(1))
    destination = _clean_place(pair.group(2))
    # "from Patna" → the leading-phrase strip handles "from"; also drop a
    # leftover trailing "on" left behind by a removed date.
    destination = re.sub(r"\s+on$", "", destination, flags=re.I).strip()
    if not source or not destination or source.lower() == destination.lower():
        return None
    return {
        "source": source,
        "destination": destination,
        "date": journey_date,
        "travelClass": travel_class,
    }
