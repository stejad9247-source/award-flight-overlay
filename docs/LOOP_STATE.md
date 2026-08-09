# Loop State ? Award Flight Overlay

Persistent memory for the autonomous delivery loop.

## Current snapshot

| Field | Value |
|-------|-------|
| Timestamp (UTC) | 2026-08-09T05:30:00Z |
| Branch | `main` |
| Phase | **2 ? P2-T3 spike complete (PENDING-REAL-FIXTURES)** |
| Current goal | Stop for human GF captures + Phase 3 UI approval |

## Completed work

- [x] P2-T1 searches; P2-T2 matcher; fixture capture infrastructure
- [x] P2-T3 parse risk-spike (synthetic HTML only)
  - Layered parser + isolated selectors
  - Vitest on disk fixtures
  - `/v1/matches` round-trip MATCHED + NO_MATCH
  - Report: `docs/SPIKE_GOOGLE_FLIGHTS_PARSING.md` ? **Phase 3 UI NO-GO** until real captures

## Test status

| Check | Result |
|-------|--------|
| Extension vitest + fixture validate tests | Pending final gate |
| pytest (incl. round-trip) | Pending final gate |
| CI | Pending push |

## Known limitations

- **No human-captured Google Flights HTML** yet ? all parse conclusions are PENDING-REAL-FIXTURES.
- 24h selector stability diff not run (needs re-capture).
- Collapsed cards lack flight numbers ? matcher often POSSIBLE_MATCH only.

## Deferred / next

1. **Human:** Capture real GF HTML (`docs/fixture-capture.md`); optional 24h re-capture.
2. **Eng (after captures):** Retune selectors; refresh spike matrix; request Phase 3 UI approval separately.
3. Do **not** start extension content scripts / host permissions / overlay UI without explicit approval.

## History

| When (UTC) | Event |
|------------|-------|
| 2026-08-09 | Fixture infra; P2-T3 spike NO-GO pending real fixtures |
