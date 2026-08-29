# Loop State — Award Flight Overlay

Persistent memory for the autonomous delivery loop.

## Current snapshot

| Field | Value |
|-------|-------|
| Timestamp (UTC) | 2026-08-29T17:30:00Z |
| Branch | `main` |
| Phase | **3 — P3-T1 shipped and live-verified; P3-T2 partially done** |
| Current goal | Human decision on ADR-015 (seats.aero) and round-trip strategy |

## Provider decisions closed (2026-08-29)

| Item | Outcome |
|------|---------|
| **ADR-015** seats.aero | **Rejected** — official API is compliant but needs a paid Pro plan; owner rules out paid subscriptions. |
| **ADR-016** point.me | **Blocked** — no public/partner/developer API at any price; session-cookie automation forbidden. |
| **Consequence** | No zero-cost live award feed exists (B-DATA-001). Real data must come from **manual import (Mode B)**. |

## Awaiting human input

| Item | Needs |
|------|-------|
| **Round-trip strategy** (P3-T2 remainder) | Captured round-trip fixture, plus a decision on round-trip cash price vs CPP. |

## Live verification (2026-08-29, JFK→LAX Sep 16)

- Collapsed `POSSIBLE_MATCH` chips appear only on nonstops inside the mock's 08:00 ±60 min window (7:00, 8:00); 6:00 AM and all 1-stops stay blank.
- Chip now prints the departure it matched, so bottom-of-card placement is not read as the next row.
- Fixed: arrival time was being read as departure when GF rendered the range without a parseable separator.

## Completed work

- [x] P2-T3 spike with real fixtures → CONDITIONAL-GO (reduced-fields)
- [x] P3-T1 Google Flights overlay MVP
  - GF-only content script + documented permissions
  - MutationObserver parser bridge; UNPARSED → COLLAPSED_PARSED → EXPANDED_PARSED
  - Badges: POSSIBLE_MATCH estimated on collapsed; MATCHED only after expanded flight#
  - Side panel: offers, CPP estimate, static Amex table, placeholder deep link
  - `POST /v1/client-logs` sanitized diagnostics
  - Vitest + Playwright fixture-replay; ADR-014; MANUAL_TESTING.md

## Test status

| Check | Result |
|-------|--------|
| Extension vitest + fixture validate | **25 + 5 passed** |
| Playwright fixture-replay | **3 passed** |
| `uv run pytest` | **51 passed** |
| ruff | Pass |
| pnpm format/typecheck/build | Pass |
| `pnpm fixtures:validate` | OK |

## Known limitations

- Round-trip GF results explicitly skipped (logged); one-way only in P3-T1
- True 24h same-URL selector stability pair still outstanding
- Metro city-only form fields may lack IATA; host segments used as fallback
- Mock award inventory only; placeholder booking URLs
- CPP computed client-side pending dedicated P2-T4 API surface
- Some captures named `collapsed` still contain an expanded row in the DOM

## Deferred / next

1. **Human:** approve or reject ADR-015 (seats.aero); decide round-trip strategy
2. **P3-T2 remainder:** round-trip support once a real fixture is captured
3. **P5-T1:** `SeatsAeroProvider` behind `PROVIDERS_SEATSAERO_ENABLED`, only after ADR-015 approval
4. Do **not** auto-expand cards or broaden host permissions
5. Do **not** implement point.me via session cookies — blocked by ADR-009 / ADR-016

## Provider position (2026-08-29)

- **seats.aero:** official Partner API exists; Pro key is non-commercial, 1,000 req/day, may be geo-restricted. Viable as Mode D pending ADR-015 approval.
- **point.me:** no public/partner/developer API; Gateway is a private B2B embed. Blocker B-PM-001 stands. A paid subscription does not grant integration rights.

## History

| When (UTC) | Event |
|------------|-------|
| 2026-08-09 | Fixture infra; P2-T3 spike; real fixtures; P3-T1 reduced-fields overlay |
