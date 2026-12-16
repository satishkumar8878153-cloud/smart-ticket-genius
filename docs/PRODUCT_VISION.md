# Smart Ticket AI — Product Vision

**We don't just find trains. We help passengers make better journey decisions.**

Smart Ticket AI is an AI-powered Railway Journey Decision Assistant, not a
train-search or booking app. Flow: **Search → Understand → Compare → Decide → Rescue**.

## Principles (non-negotiable)

1. **One canonical engine.** Smart Search, Mission AI and every chat entry
   point use the same verified timetable search. The LLM parses intent and
   explains results; it never invents trains, availability, fares or
   confirmation percentages.
2. **Honest data labels.** Timetable, live and unverified information are
   always labelled separately. When live data is missing, the product says
   UNAVAILABLE / not verified — it never guesses.
3. **Route-aware nearby stations.** An alternate boarding/destination station
   is shown only when a real train serves it in the right direction toward
   the passenger's destination. Nearby ≠ relevant.
4. **Explainable recommendations.** Every recommendation says why it is
   suggested and what is not verified.
5. **Connection protection.** A delayed first train can break an onward
   journey (the founding incident: a delayed Jan Shatabdi connection).
   Connection Risk assesses scheduled buffer today and live ETA when an
   authorised live source exists; rescue options must be verified, never
   imaginary. Never advise leaving a train without reliable evidence.

## Modules and status (2026-12-17)

| # | Module | Status |
|---|--------|--------|
| 1 | Smart Railway Search | Working — timetable search, honest labels; operating day not verified |
| 2 | Dynamic Nearby Station Intelligence | Partial — route-validated, candidates from curated clusters |
| 3 | Mission AI | Working on canonical engine (home + /chat) |
| 4 | Smart Recommendation Engine | Working — explainable ranking v2 |
| 5 | Connection Risk Intelligence | v0 — timetable-buffer assessment, live risk UNAVAILABLE without live ETA |
| 6 | Traffic & Operational Intelligence | Not built — needs authorised disruption data |
| 7 | Smart Connection Rescue | Hint only — verified alternatives via Smart Search |
| 8 | Live Railway Information | Not connected — needs authorised provider (e.g. IRCTC TIES) |
| 9 | Booking Integration | Not built — needs authorised booking partner; deep-link to IRCTC |
| 10 | Personal Journey Intelligence | Thin — recent searches only; saved trips need sign-in |

See `docs/AUDIT-2026-12-17.md` for the full audit.

## Priorities

1. Stable backend, reliable timetable, nearby search, tests, security.
2. Authorised live availability / running status, connection risk with live ETA, rescue.
3. Mobile app, notifications, saved journeys, booking partner.
4. Growth, partnerships, B2B.

No claim about live availability, prediction accuracy, traffic intelligence
or booking may be made until the implementation and evidence exist.
