# Loop State ? Award Flight Overlay

Persistent memory for the autonomous delivery loop.

## Current snapshot

| Field | Value |
|-------|-------|
| Timestamp (UTC) | 2026-08-09T05:10:00Z |
| Branch | `main` |
| Phase | **2 ? P2-T2 complete; awaiting approval** |
| Current goal | Stop after P2-T2 reviewer pass |

## Completed work

- [x] Phase 0 docs + Phase 1 scaffold
- [x] P2-T1 resource-oriented searches API
- [x] P2-T2 offline airport TZ (`airportsdata`) + explainable matcher
- [x] `POST /v1/matches` host itinerary vs award offers
- [x] Golden match fixtures (10 scenarios) + TZ unit tests
- [x] ADR-013 scoring rules; mock search no longer claims MATCHED
- [x] OpenAPI export + hand-synced TS (`MatchResult.signals`, match compare types)

## Test status

| Check | Result |
|-------|--------|
| `uv run pytest` | **46 passed** |
| `uv run ruff check` / format | Pass |
| `pnpm format/lint/typecheck/build` | Pass |
| Docker Compose health | Pass (`/ready`) |
| GitHub Actions | **success** ? https://github.com/stejad9247-source/award-flight-overlay/actions/runs/31295773773 |
| Independent security review | **PASS** ? no critical/high |

## Known limitations

- Search state remains **ephemeral in-memory**.
- Host itinerary must be **provided in the API payload** (no Google Flights DOM parsing yet).
- Matcher is not wired into the extension UI.
- OpenAPI?TypeScript codegen still hand-synced (ADR-012); drift CI covers path/schema sets.
- Airport TZ uses `airportsdata`; unknown IATA fail-closed to POSSIBLE_MATCH.

## Deferred / next task (do not start)

**P2-T3 (proposed):** Google Flights DOM parsing **risk-spike** ? fixture-driven content-script parser answering (1) can route/date/time/price be extracted from saved GF HTML, (2) selector stability, (3) can a fixture award offer be matched via the P2-T2 matcher. Report findings before any extension UI.

**Later:** OpenAPI?TS codegen; CPP (backlog P2-T4); persistence.

## Scoring decisions (ADR-013)

- No flight number + within ±60 ? **POSSIBLE_MATCH** (never MATCHED from time alone).
- Flight number + within ±30 ? **MATCHED** when hard filters pass.
- Flight number + outside ±30 ? **NO_MATCH**.
- Unknown airport TZ ? never **MATCHED**.

## History

| When (UTC) | Event |
|------------|-------|
| 2026-08-08 | Phase 1 CI green; P2-T1 approved |
| 2026-08-09 | P2-T2 matcher + airport TZ implemented; CI + reviewer PASS |
