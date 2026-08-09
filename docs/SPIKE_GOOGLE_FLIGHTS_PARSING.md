# Spike: Google Flights DOM Parsing (P2-T3)

**Date:** 2026-08-09 (updated with real fixtures)  
**Status:** **REAL-FIXTURES ANALYZED**  
**Code evidence:** `apps/extension/src/parsing/*`, real HTML under `apps/extension/tests/fixtures/google-flights/`, synthetic samples under `apps/extension/tests/samples/gf-parse/`, vitest + `/v1/matches` round-trip tests.

## Executive recommendation

| Option | Recommendation |
|--------|----------------|
| Overlay-on-GF as planned (full fields incl. flight#) | **NO-GO for collapsed-only UX** — flight numbers / aircraft are expanded-only on real DOM |
| Overlay-with-reduced-fields | **CONDITIONAL-GO** — collapsed aria yields route, date, times, airline, stops, duration, price reliably |
| Pivot to manual-import-first | **Not required yet** — aria quality is good enough for a reduced-fields overlay spike |

**Verdict for Phase 3 extension UI:** **CONDITIONAL-GO (reduced-fields first).**  
Do **not** ship a compact badge that requires flight numbers. Phase 3 may proceed with times/airline/stops/duration/price overlays and `POSSIBLE_MATCH` when flight# is absent; exact `MATCHED` needs expanded-card parse or a secondary detail fetch.

---

## Spike questions

### 1) Can route/date/times/stops/duration/airline/price be extracted reliably?

| Answer on synthetics | Answer on real GF (14 captures, 2026-08-09) |
|----------------------|-----------------------------------------------|
| **Yes** for collapsed cards via aria + structural hooks | **Yes** for collapsed fields via aria summaries + dedicated time/duration/price labels |

Real GF cards are plain `li` under `[role="list"]` (**no** `role="listitem"`). Primary anchor is the itinerary summary aria:

`From {price} US dollars. {Nonstop|N stop} flight with {airline}. Leaves … at {dep} … arrives … at {arr}…. Total duration …. Layover…`

### 2) How stable are extraction anchors?

| Layer | Expected stability | Spike evidence (real) |
|-------|--------------------|------------------------|
| `aria-label` / roles | Medium–high (best bet) | **Primary** for search + collapsed card fields across all 14 fixtures |
| Structural text (expanded) | Medium | Flight# / aircraft only appear as visible text (`F9 3787EconomyAirbus A320neo…`) |
| Obfuscated class names | **Low** — last resort | `li.pIav2d` observed but **not** used as primary (registered in fragility list) |

**24h re-capture stability diff:** **Partial (proxy).**  
No true same-URL re-capture ~24h later yet (all HTML captured 2026-08-09). Proxy pairs (same route, adjacent departure dates) keep identical extraction **layers**:

| Pair | Card layer | dep/arr/airline/price layers | Collapsed flight# |
|------|------------|------------------------------|-------------------|
| IAD→NRT 2026-08-27 vs 08-28 collapsed | aria | aria / aria / aria / aria | absent |
| JFK→LAX 2026-09-05 vs 09-06 collapsed | aria | aria / aria / aria / aria | absent |

**Follow-up still needed:** re-open one saved URL ~24h later, re-capture, and confirm aria strings did not rename.

### 3) Can extracted itinerary flow through `POST /v1/matches`?

| Case | Result |
|------|--------|
| Synthetic expanded host + matching mock offer | **MATCHED** (`test_roundtrip_matched_and_no_match_synthetic`) |
| Real expanded host (flight# present) + matching mock offer | **MATCHED** (`test_roundtrip_matched_from_real_gf_host`) |
| Real/synthetic host + wrong destination/flight | **NO_MATCH** |

Evidence: `services/api/tests/test_gf_parse_roundtrip.py`. Host payloads come from `toHostItineraryPayload()` over real fixture parses (see `_spike-analysis.json` artifact from vitest).

---

## Extraction success matrix

### Synthetic (unchanged)

Fixtures in `apps/extension/tests/samples/gf-parse/`.

| Fixture | origin | dest | date | dep | arr | +1 day | airline | stops | connects | duration | price | flight# | aircraft |
|---------|--------|------|------|-----|-----|--------|---------|-------|----------|----------|-------|---------|----------|
| collapsed | aria | aria | aria | aria | aria | n/a | aria | aria | — / aria | aria | aria | **absent** | **absent** |
| expanded | aria | aria | aria | aria | aria | n/a | aria | aria | — | aria | aria | structural | structural |
| overnight +1 | aria | aria | aria | aria | aria | **yes** | aria | aria | — | aria | aria | structural | — |
| known-results broken | aria | aria | aria | — | — | — | — | — | — | — | — | — | — |

Broken fixture status: **`EXTRACTION_FAILURE`** (not silent empty).

### Real Google Flights (human captures)

Layers below are for the **first itinerary card** after retuning selectors (aria first; className unused).

| Fixture | origin | dest | date | dep | arr | airline | stops | duration | price | flight# | aircraft |
|---------|--------|------|------|-----|-----|---------|-------|----------|-------|---------|----------|
| BWI→DFW collapsed | aria | aria | aria | aria | aria | aria | aria | aria | aria | **absent** | **absent** |
| BWI→DFW expanded | aria | aria | aria | aria | aria | aria | aria | aria | aria | structural | structural |
| IAD→NRT 08-27 collapsed* | aria | aria | aria | aria | aria | aria | aria | aria | aria | structural† | structural† |
| IAD→NRT 08-27 expanded | aria | aria | aria | aria | aria | aria | aria | aria | aria | structural | structural |
| IAD→NRT 08-28 collapsed | aria | aria | aria | aria | aria | aria | aria | aria | aria | **absent** | **absent** |
| IAD→NRT 08-28 expanded | aria | aria | aria | aria | aria | aria | aria | aria | aria | structural | structural |
| JFK→LAX 09-05/06/08 collapsed | aria | aria | aria | aria | aria | aria | aria | aria | aria | **absent** | **absent** |
| JFK→LAX 09-05/06/08 expanded | aria | aria | aria | aria | aria | aria | aria | aria | aria | structural | structural |
| LAX→JFK 09-05 collapsed/expanded | aria | aria | aria | aria | aria | aria | aria | aria | aria | absent / structural | absent / structural |

\* Some files named `collapsed` still contain one expanded row in the saved DOM.  
† When a card is detected expanded, flight#/aircraft parse from visible text; collapsed cards force those fields null.

**Sample real values (BWI→DFW collapsed):** Frontier, 2:24 PM→4:57 PM, nonstop, $94, date 2026-08-24.  
**Sample real values (BWI→DFW expanded):** flight `F93787`, aircraft `Airbus A320neo`.

### Collapsed vs expanded (real)

| Field | Collapsed | Expanded |
|-------|-----------|----------|
| Times, airline, stops, duration, price | Present (aria) | Present (aria) |
| Flight number | **Absent** (expected) | Present (structural text) |
| Aircraft | **Absent** (expected) | Present (structural text) |
| Operated by | In summary aria when codeshare | Same |

**Implication for Phase 3:** Compact badge **must not** depend on flight numbers unless the user expands a row (or we add a detail scrape). Matcher will often land on **POSSIBLE_MATCH** (±60 window, no flight number) for collapsed-only overlays — consistent with ADR-006/013.

**Metro caveat:** JFK→LAX 2026-09-06 form aria is city-only (`New York` / `Los Angeles`) without IATA; airport-code searches (BWI/DFW/IAD/NRT/JFK/LAX) encode codes in `Where from?/to?` aria.

---

## Fragility register

| Anchor | Layer | Stability | Fallback |
|--------|-------|-----------|----------|
| `input[aria-label*="Where from"]` | aria | medium-high | structural search form; **avoid** bare `*="From"` (matches “Washington”) |
| `Track prices … departing YYYY-MM-DD` | aria | medium | Departure chip text (non-ISO) |
| Results `li` via summary `From … dollars` | aria | medium-high | *(last)* `li.pIav2d` |
| `Departure time:` / `Arrival time:` **prefix** | aria | medium-high | summary “Leaves/arrives at …” clocks |
| Summary “flight with {airline}” | aria | medium | — |
| Expanded `XX NNNNEconomy{Aircraft}` text | structural | medium | treat missing as collapsed |
| `li.pIav2d` / `.afoFrag*` | className | **high risk** | never primary; alert on use |

Every class-name dependency is a **fragility risk**. Production parser should metric/log when `layer === 'className'`.

---

## Loud failure behavior

If `expectResults=true` and zero cards extract → status `EXTRACTION_FAILURE` with explicit message.  
Covered by `synthetic_known_results_broken.html` vitest. Real fixtures currently extract ≥1 card each (status `ok`).

---

## Architecture (supporting code)

- Selectors **only** in `apps/extension/src/parsing/google-flights-selectors.ts` (+ `GF_DOM`)
- Parser: `parse-google-flights.ts` (layered fallback; records layer per field; real-GF card discovery + expanded text for flight#/aircraft)
- No extension manifest / content script / host permission changes
- No live network; HTML from disk only
- Vitest + happy-dom loads saved files (`tests/parse-google-flights.test.ts`)
- Match round-trip via FastAPI `POST /v1/matches`

---

## Go / no-go for Phase 3 UI

**CONDITIONAL-GO for reduced-fields overlay UI; NO-GO for flight#-dependent compact badges.**

Reasoning:

1. Fourteen human GF captures parse successfully with **aria-first** selectors.
2. Collapsed fields needed for a useful overlay (times, airline, stops, duration, price, route/date) extract cleanly.
3. Flight numbers / aircraft require expanded DOM text — not available on collapsed cards.
4. `/v1/matches` returns **MATCHED** on real expanded hosts with flight numbers; collapsed hosts should expect **POSSIBLE_MATCH**.
5. True 24h same-URL stability pair is still outstanding (proxy pairs look good).

**Approved next eng steps (still not full Phase 3 until you review)**

1. ~~Retune selectors against real DOM~~ **done**
2. ~~Wire real host itinerary → `/v1/matches`~~ **done**
3. After review: scope Phase 3 UI to reduced-fields + POSSIBLE_MATCH UX; optional expand-to-enrich for MATCHED

**Human follow-ups**

1. Capture one same-URL fixture ~24h later; attach a true stability diff.
2. Optional: empty/error GF states.
3. Confirm metro-area searches (city-only form) product behavior (map city → airport vs require IATA).
