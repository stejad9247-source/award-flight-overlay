# Loop State — Award Flight Overlay

Persistent memory for the autonomous delivery loop.

## Current snapshot

| Field | Value |
|-------|-------|
| Timestamp (UTC) | 2026-08-30T05:20:00Z |
| Branch | `main` |
| Phase | **3/6 — overlay live; watchlist shipped; round-trip + persistence remain** |
| Current goal | Human RT fixture for return-leg matching; P2-T5/P2-T6 if needed |

## Provider decisions closed (2026-08-29)

| Item | Outcome |
|------|---------|
| **ADR-015** seats.aero | **Rejected** — official API is compliant but needs a paid Pro plan; owner rules out paid subscriptions. |
| **ADR-016** point.me | **Blocked** — no public/partner/developer API at any price; session-cookie automation forbidden. |
| **Consequence** | No zero-cost live award feed exists (B-DATA-001). Real data must come from **manual import (Mode B)**. |

## Awaiting human input

| Item | Needs |
|------|-------|
| **Round-trip return leg** (P3-T2 remainder) | Human-captured RT fixture. Combined outbound+return award pricing is still out of scope (ADR-017). |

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
- [x] Multi-program mock + manual import + flexible-date search
- [x] Side panel filters/sort + cheapest-nearby-dates calendar
- [x] P6-T1 on-demand watchlist (`/v1/watches`, side panel Check now)
  - No background provider polling (compliance)
  - `real_data_only` ignores synthetic mock inventory
  - In-memory until P2-T5 persistence
- [x] ADR-017: round-trip overlay is outbound-only; CPP hidden when cash is a RT total
- [x] P2-T7 user-data export/delete; imports and watches persist on disk

## Test status

| Check | Result |
|-------|--------|
| Extension vitest + fixture validate | **57 + 5 passed** |
| Playwright fixture-replay | **3 passed** (last run 2026-08-29) |
| `uv run pytest` | **76 passed** |
| ruff | Pass |
| pnpm format/typecheck/build | Pass |
| `pnpm fixtures:validate` | OK |

## Known limitations

- Round-trip GF pages badge outbound only; CPP hidden (ADR-017). Return-leg matching needs a captured fixture
- Search jobs stay ephemeral (ADR-011). Imports and watches persist under `DATA_DIR` (default `.data/`)
- True 24h same-URL selector stability pair still outstanding
- Metro city-only form fields may lack IATA; host segments used as fallback
- Mock award inventory only unless the user imports rows; placeholder booking URLs
- CPP computed client-side pending dedicated P2-T4 API surface
- Some captures named `collapsed` still contain an expanded row in the DOM

## Deferred / next

1. **P3-T2 remainder:** return-leg matching once a human captures a RT fixture (ADR-017 covers outbound)
2. **P2-T5:** persist search jobs to Postgres if we ever need them after restart
3. **P2-T6:** Redis cache + rate limit
4. Do **not** auto-expand cards or broaden host permissions
5. Do **not** implement point.me via session cookies — blocked by ADR-009 / ADR-016
6. Do **not** add background award polling — watches stay on-demand

## Provider position (2026-08-29)

- **seats.aero:** official Partner API exists, but ADR-015 is **rejected** (paid plan). Do not implement.
- **point.me:** no public/partner/developer API; Gateway is a private B2B embed. Blocker B-PM-001 stands. Session-cookie automation is forbidden.

## History

| When (UTC) | Event |
|------------|-------|
| 2026-08-30 | P6-T1 watchlist; ADR-017 outbound RT; P2-T7 persist/export user data |
| 2026-08-29 | Provider decisions closed; multi-program mock; manual import; flexible dates; side-panel filters |
| 2026-08-09 | Fixture infra; P2-T3 spike; real fixtures; P3-T1 reduced-fields overlay |
