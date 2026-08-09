# Spike: Google Flights DOM Parsing (P2-T3)

**Date:** 2026-08-09  
**Status:** **PENDING-REAL-FIXTURES**  
**Code evidence:** `apps/extension/src/parsing/*`, synthetic HTML under `apps/extension/tests/samples/gf-parse/`, vitest + `/v1/matches` round-trip tests.

## Executive recommendation

| Option | Recommendation |
|--------|----------------|
| Overlay-on-GF as planned | **NO-GO until real captures exist** |
| Overlay-with-reduced-fields | **CONDITIONAL** — plausible for collapsed-card fields once real HTML confirms aria/structure |
| Pivot to manual-import-first | **Fallback** if real fixtures show aria-labels are insufficient / highly volatile |

**Verdict for Phase 3 extension UI:** **NO-GO (pending human fixtures).**  
Synthetic samples prove the *architecture* (layered selectors, loud `EXTRACTION_FAILURE`, match round-trip) but **must not** be treated as evidence that live Google Flights markup is parseable.

---

## Spike questions

### 1) Can route/date/times/stops/duration/airline/price be extracted reliably?

| Answer on synthetics | Answer on real GF |
|----------------------|-------------------|
| **Yes** for collapsed cards via aria + structural hooks | **PENDING-REAL-FIXTURES** |

Synthetic success does **not** generalize. Real GF must be captured per `docs/fixture-capture.md` and re-run through the same matrix.

### 2) How stable are extraction anchors?

| Layer | Expected stability | Spike evidence |
|-------|--------------------|----------------|
| `aria-label` / roles | Medium–high (best bet) | Primary layer on synthetics |
| Structural position / landmarks | Medium | `data-afo-*` stand-ins; real GF needs role/relative paths |
| Obfuscated class names | **Low** — last resort | Documented in `GF_CLASSNAME_FRAGILITY_REGISTER` |

**24h re-capture stability diff:** **PENDING** — no human pair of same-search captures yet.  
**Procedure when available:** capture `gf_*_YYYYMMDD.html` twice ~24h apart for the same search; run parser; diff which fields change layer or fail; append table to this doc.

### 3) Can extracted itinerary flow through `POST /v1/matches`?

| Case | Result (synthetic host + mock-shaped offers) |
|------|-----------------------------------------------|
| Matching flight number / route / time | **MATCHED** (`test_gf_parse_roundtrip.py`) |
| Wrong destination / flight | **NO_MATCH** with signals |

Evidence: `services/api/tests/test_gf_parse_roundtrip.py` → `POST /v1/matches`.  
Still **PENDING-REAL-FIXTURES** for host itineraries sourced from real GF HTML.

---

## Extraction success matrix (synthetic only)

Fixtures in `apps/extension/tests/samples/gf-parse/`.

| Fixture | origin | dest | date | dep | arr | +1 day | airline | stops | connects | duration | price | flight# | aircraft |
|---------|--------|------|------|-----|-----|--------|---------|-------|----------|----------|-------|---------|----------|
| collapsed | aria | aria | aria | aria | aria | n/a | aria | aria | — / aria | aria | aria | **absent** | **absent** |
| expanded | aria | aria | aria | aria | aria | n/a | aria | aria | — | aria | aria | structural | structural |
| overnight +1 | aria | aria | aria | aria | aria | **yes** | aria | aria | — | aria | aria | structural | — |
| known-results broken | aria | aria | aria | — | — | — | — | — | — | — | — | — | — |

Broken fixture status: **`EXTRACTION_FAILURE`** (not silent empty).

### Collapsed vs expanded

| Field | Collapsed | Expanded |
|-------|-----------|----------|
| Times, airline, stops, duration, price | Present | Present |
| Flight number | **Absent** (expected) | Present |
| Aircraft | **Absent** (expected) | Present |
| Operated by | Often absent | Present when codeshare |

**Implication for Phase 3:** Compact badge cannot depend on flight numbers unless the card is expanded or a secondary fetch exists. Matcher may often land on **POSSIBLE_MATCH** (±60 window, no flight number) for collapsed-only overlays — consistent with ADR-006/013.

---

## Fragility register

| Anchor | Layer | Stability | Fallback |
|--------|-------|-----------|----------|
| `input[aria-label*="Where from"]` | aria | medium-high | structural search form position |
| Results `[role="listitem"]` | aria/structural | medium | *(last)* obfuscated card class |
| Departure `aria-label*="Departure time"` | aria | medium | structural time node |
| `.afoFrag*` class stand-ins | className | **high risk** | never primary; alert on use |
| Expanded-only flight number | structural/aria | medium | treat missing as collapsed; POSSIBLE_MATCH path |

Every class-name dependency is a **fragility risk**. Production parser should metric/log when `layer === 'className'`.

---

## Loud failure behavior

If `expectResults=true` and zero cards extract → status `EXTRACTION_FAILURE` with explicit message.  
Covered by `synthetic_known_results_broken.html` vitest.

---

## Architecture (supporting code)

- Selectors **only** in `apps/extension/src/parsing/google-flights-selectors.ts`
- Parser: `parse-google-flights.ts` (layered fallback; records layer per field)
- No extension manifest / content script / host permission changes
- No live network; HTML from disk only
- Vitest + happy-dom loads saved files
- Match round-trip via FastAPI `POST /v1/matches`

---

## Go / no-go for Phase 3 UI

**NO-GO for shipping overlay-on-GF UI now.**

Reasoning:

1. Zero human-captured GF HTML in `tests/fixtures/google-flights/`.
2. Synthetic success is necessary but not sufficient.
3. Collapsed cards likely lack flight numbers → badge UX must respect POSSIBLE_MATCH rules (ADR-004/006).
4. Need at least one 24h stability pair before trusting selectors.

**Next human steps**

1. Capture real fixtures per `docs/fixture-capture.md` (results + empty + expanded if possible).
2. Re-run vitest against real files; fill the success matrix with real layers.
3. Capture the same search ~24h later; attach stability diff.
4. Re-evaluate: overlay-with-reduced-fields vs manual-import-first.

**Next eng steps (after captures, still not UI)**

1. Retune selectors against real DOM (keep literals in config module only).
2. Wire parser output → `/v1/matches` in an integration test using real host itinerary.
3. Only then propose Phase 3 UI scope for approval.
