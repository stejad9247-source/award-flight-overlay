# Architecture — Award Flight Overlay

**Status:** Phase 0 (design)  
**Last updated:** 2026-08-07  
**Style:** Modular monolith first; no distributed microservices without a documented ADR.

## 1. System context

```mermaid
flowchart LR
  user[User]
  gf[GoogleFlights]
  ext[ChromeExtension_MV3]
  api[LocalFastAPI]
  web[NextDashboard]
  pg[(PostgreSQL)]
  redis[(Redis)]
  providers[AwardProviders]

  user --> gf
  user --> ext
  user --> web
  ext -->|"normalized itinerary JSON"| api
  web --> api
  api --> pg
  api --> redis
  api --> providers
  providers -->|"Mock / ManualImport / future"| api
  ext -->|"open booking URL new tab"| gf
```

**Trust boundary:** Everything inside the user’s machine (extension ↔ localhost API ↔ Docker Compose DB/cache) is the default trust zone. Third-party sites and future APIs are untrusted; only normalized metadata crosses outbound.

## 2. Monorepo layout (target)

```
apps/
  extension/     Chrome MV3, React + TypeScript + Vite
  web/           Next.js dashboard (settings, imports, explorer, alerts UI)

services/
  api/           FastAPI: search orchestration, matching, scoring, HTTP APIs
  worker/        Background jobs, alerts, cache cleanup (same codebase initially)

packages/
  contracts/     OpenAPI / shared schemas & generated types
  domain/        Normalization, matching, scoring, CPP (TS and/or Python shared logic)
  ui/            Shared UI components / tokens
  config/        ESLint, TSConfig, env validation schemas

docs/            Product, architecture, compliance, threat model, loop state, backlog
```

**Tooling:** pnpm + Turborepo; Python 3.12+; Docker Compose for Postgres + Redis; GitHub Actions for lint/typecheck/unit/build.

## 3. Runtime components

### 3.1 Extension (`apps/extension`)

| Piece | Responsibility |
|-------|----------------|
| Content script | Google Flights host adapter: parse visible results, inject badge/panel |
| Service worker | Message routing, settings cache, API calls to local backend |
| Side panel / popup | Full result details, privacy summary, recommendation explanation |
| Options page | Backend URL, provider toggles, consent, privacy |

**Permissions (target minimum):**

- Host permissions: only Google Flights URL patterns (+ later hosts via ADR)
- `storage` for local preferences
- Optional `sidePanel` if used
- **No** broad `<all_urls>`, **no** `webRequest` blocking, **no** cookie APIs for third-party sites

### 3.2 API (`services/api`)

Modular monolith modules:

1. **Ingest** — validate `SearchRequest` / itinerary payloads  
2. **Normalize** — `NormalizedItinerary`, `CashOffer`  
3. **Provider registry** — feature flags, consent checks, adapters  
4. **Match & score** — `MatchResult` with reasons  
5. **Value** — CPP + recommendation explanation  
6. **Persistence** — preferences, imports, search history (user-owned)  
7. **Cache** — Redis TTLs keyed by normalized itinerary hash + provider  

### 3.3 Worker (`services/worker`)

Same process or lightweight sibling in MVP:

- Cache cleanup
- Alert evaluation (Phase 6)
- Import batch processing if needed

### 3.4 Web (`apps/web`)

Local-only Next.js UI for settings, manual import, results explorer, saved searches. Proxies to local API; no cloud auth required for MVP personal use (local session optional later).

## 4. Provider adapter interface

```text
AwardProvider
  id: str
  display_name: str
  capabilities: {...}
  search_awards(request: SearchRequest) -> list[AwardOffer]
  health() -> ProviderHealth
```

| Adapter | Phase | Notes |
|---------|-------|-------|
| `MockAwardProvider` | 1 | Deterministic fixtures; always on in tests |
| `ManualImportProvider` | 1–4 | Reads user-imported JSON/CSV store |
| `PointsMeConnector` | 5+ | Interface + flag + mock; live only after compliance ADR |
| `OfficialAwardApiProvider` | 5+ | Template for licensed HTTP APIs |

**Forbidden patterns:** headless login, cookie export, CAPTCHA solvers, credential vaults for third parties, stealth browser automation.

## 5. Host adapter interface

```text
HostAdapter
  host_id: "google_flights"
  can_parse(url, document): bool
  extract_itineraries(document): ExtractionResult
  inject_ui(anchor, AwardBadgeProps): void
```

Fail closed: uncertain parse → empty extraction + diagnostic code `ADAPTER_NEEDS_UPDATE`.

**Testing:** Playwright against **static HTML fixtures only**—never against live Google Flights in CI.

## 6. Matching pipeline

```mermaid
flowchart TD
  cash[CashNormalizedItinerary]
  awards[AwardOffers]
  hard[HardFilter_orig_dest_date_cabin]
  seg[SegmentCount_AirportSequence]
  flt[Carrier_FlightNumber]
  time[DepartureArrivalWindows]
  score[SimilarityScore]
  out[MATCHED_POSSIBLE_NO_MATCH]

  cash --> hard
  awards --> hard
  hard --> seg --> flt --> time --> score --> out
```

Configurable windows and weights live in domain config. Match reasons persisted on `MatchResult`.

## 7. Data stores

| Store | Use |
|-------|-----|
| PostgreSQL | User preferences, imported awards, saved searches, alerts, audit of imports |
| Redis | Award search cache, rate limits, job state |
| Chrome `storage.local` | Extension settings, privacy ack, last backend URL |

**No** third-party credentials in any store.

## 8. API surface (initial sketch)

| Method | Path | Purpose |
|--------|------|---------|
| GET | `/health` | Liveness + paper/local mode flags |
| POST | `/v1/search` | Itinerary in → matched awards + CPP + recommendation |
| GET/PUT | `/v1/preferences` | User preferences |
| POST | `/v1/imports/awards` | Manual JSON/CSV import |
| GET | `/v1/imports/awards` | List imported offers |
| DELETE | `/v1/data` | User data deletion hook |
| GET | `/v1/data/export` | User data export hook |

OpenAPI lives in `packages/contracts`; generate TS client where practical.

## 9. Security architecture (summary)

See `THREAT_MODEL.md` for full treatment.

- Loopback API bind default: `127.0.0.1`
- CORS: extension origin + local web origin only
- Optional local API token (env) for extension ↔ API
- Log redaction middleware
- Env validation via `packages/config` (Zod / Pydantic)

## 10. CI / quality gates

Every cohesive increment must pass:

- ESLint / Ruff (or equivalent)
- TypeScript `strict` + `tsc --noEmit`
- Vitest (TS domain/extension/web units)
- pytest (API/domain)
- Turbo build of changed packages
- Playwright fixture suite (when Phase 3+)

## 11. Evolution rules

1. Start modular monolith; extract worker only when jobs threaten API latency.  
2. New host or live provider requires ADR + compliance update **before** code.  
3. Prefer shared domain logic in one language first (decision in `DECISIONS.md`); duplicate only with a contract test bridge.

## 12. Domain model sketch (Phase 1 contracts)

Normative names match `PRODUCT.md` section 10. Critical fields:

| Model | Required fields (sketch) |
|-------|--------------------------|
| `Segment` | `origin`, `destination`, `dep_local`, `arr_local`, `marketing_carrier?`, `operating_carrier?`, `flight_number?` |
| `NormalizedItinerary` | `segments[]`, `cabin?`, `stops`, `duration_minutes?`, `passenger_count?`, `host_id` |
| `CashOffer` | `amount`, `currency`, `itinerary_ref`, `observed_at` |
| `AwardOffer` | provider id/name, `points`, `taxes_fees`, `tax_currency`, `program`, `cabin`, segments/route, `seats?`, `booking_link?`, `observed_at`, `freshness_ttl_seconds`, `verification_status`, `confidence`, `transfer_compatibility?`, `source_metadata` |
| `MatchResult` | `verdict` (MATCHED / POSSIBLE_MATCH / NO_MATCH), `score`, `reasons[]`, `award_offer_id`, `cash_offer_id` |
| `DataProvenance` | `provider_id`, `observed_at`, `ingest_method` (mock / manual_import / api / ...), `raw_ref?` |
| `TransferRule` | `from_currency` (e.g. Amex MR), `to_program`, `ratio`, `bonus_label?`, `observed_at`, `source` |

Default award cache TTL (proposed): **15 minutes** for search responses; manual imports use user-supplied `observed_at` + longer TTL (e.g. 24h) labeled accordingly.

## 13. Explicit non-architecture

- No Kubernetes / multi-region / message bus in MVP
- No scraping farm or residential proxies
- No shared multi-user cloud database
