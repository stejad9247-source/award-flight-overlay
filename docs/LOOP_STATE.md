# Loop State — Award Flight Overlay

Persistent memory for the autonomous delivery loop.

## Current snapshot

| Field | Value |
|-------|-------|
| Timestamp (UTC) | 2026-08-09T21:30:00Z |
| Branch | `main` |
| Phase | **3 — P3-T1 reduced-fields overlay complete** |
| Current goal | Human live GF verification via `docs/MANUAL_TESTING.md`; then propose P3-T2 |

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

1. **Human:** Live verify per `docs/MANUAL_TESTING.md`
2. **P3-T2 proposal:** harden virtualization/list section detection; optional empty-state fixtures; polish side panel a11y
3. Do **not** auto-expand cards or broaden host permissions

## History

| When (UTC) | Event |
|------------|-------|
| 2026-08-09 | Fixture infra; P2-T3 spike; real fixtures; P3-T1 reduced-fields overlay |
