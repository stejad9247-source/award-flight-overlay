# Google Flights fixtures

Human-captured HTML only. See [`docs/fixture-capture.md`](../../../../../docs/fixture-capture.md).  
Spike findings: [`docs/SPIKE_GOOGLE_FLIGHTS_PARSING.md`](../../../../../docs/SPIKE_GOOGLE_FLIGHTS_PARSING.md).

## Index

| id | route | date | state | notes |
|----|-------|------|-------|-------|
| gf_bwi_dfw_econ_oneway_20260824_*_results_20260809 | BWI→DFW | 2026-08-24 | collapsed / expanded | Domestic nonstop-capable |
| gf_iad_nrt_econ_oneway_20260827_*_results_20260809 | IAD→NRT | 2026-08-27 | collapsed* / expanded | *may include one expanded row |
| gf_iad_nrt_econ_oneway_20260828_*_results_20260809 | IAD→NRT | 2026-08-28 | collapsed / expanded | Adjacent-date pair |
| gf_jfk_lax_econ_oneway_20260905_*_results_20260809 | JFK→LAX | 2026-09-05 | collapsed / expanded | |
| gf_jfk_lax_econ_oneway_20260906_*_results_20260809 | NYC→LA metro | 2026-09-06 | collapsed / expanded | Form aria city-only (no IATA) |
| gf_jfk_lax_econ_oneway_20260908_*_results_20260809 | JFK→LAX | 2026-09-08 | collapsed / expanded | |
| gf_lax_jfk_econ_oneway_20260905_*_results_20260809 | LAX→JFK | 2026-09-05 | collapsed / expanded | Reverse domestic |

## Capture checklist (summary)

1. Open Google Flights yourself — **do not** automate.
2. Run the search; wait for the intended `state` (results / empty / error).
3. Save HTML here as `gf_{descriptor}_{state}_{YYYYMMDD}.html`.
4. Add matching `gf_{descriptor}_{state}_{YYYYMMDD}.meta.json` (schema in `../fixture-meta.schema.json`).
5. Optional screenshot under `screenshots/`.
6. Run `pnpm fixtures:validate` from repo root.
7. Update the index table above.

## Selector reconnaissance (real DOM 2026-08-09)

Canonical selectors live in `apps/extension/src/parsing/google-flights-selectors.ts`.

| Element | Candidate selector / XPath | Stable? | Notes |
|---------|---------------------------|---------|-------|
| Origin field | `input[aria-label*="Where from"]` | medium-high | Code often in aria (`Baltimore BWI`); avoid bare `*="From"` |
| Destination field | `input[aria-label*="Where to"]` | medium-high | Avoid bare `*="To"` (matches “Washington”) |
| Departure date | `[aria-label*="Track prices"][aria-label*="departing"]` | medium | ISO in label; Departure chip is non-ISO |
| Results row | `[aria-label^="From "][aria-label*="dollar"]` → ancestor `li` | medium-high | **No** `role="listitem"` on real GF |
| Price / airline / stops | summary aria + `N US dollars` / `Nonstop flight.` | medium-high | |
| Times | `[aria-label^="Departure time"]` / `^="Arrival time"` | medium-high | Prefix-only (summary contains “arrives at”) |
| Flight number / aircraft | expanded visible text `XX NNNNEconomy{Aircraft}` | medium | Absent when collapsed |

## Compliance

- No cookies, tokens, or account HTML in commits.
- Playwright may later **replay** these fixtures offline; never use it to capture live GF.
- Generated `_*.json` analysis artifacts under this folder are gitignored.
