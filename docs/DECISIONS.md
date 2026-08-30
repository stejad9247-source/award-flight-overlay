# Architecture Decision Records (ADRs)

**Status:** Phase 0 approved; Phase 1 in progress  
**Last updated:** 2026-08-08

Format: short ADRs. Status = Proposed | Accepted | Superseded | Rejected.

---

## ADR-001: Local-first modular monolith

- **Status:** Accepted
- **Context:** Personal tool; need fast iteration; avoid premature distributed systems.
- **Decision:** pnpm/Turborepo monorepo with `apps/extension`, `apps/web`, `services/api` (+ worker as same deployable initially), shared `packages/*`. Postgres + Redis via Docker Compose.
- **Consequences:** Simple local ops; worker extraction requires a later ADR if needed.

## ADR-002: No live third-party award automation in MVP

- **Status:** Accepted
- **Context:** points.me / airline / Amex automation risks ToS and credential abuse.
- **Decision:** MVP providers = Mock + ManualImport. Points.me and Official API are interfaces + mocks/templates only until a compliance ADR and human approval. Provider capability model declared early for future authorized providers.
- **Consequences:** Award overlays in early demos use fixtures/imports; live inventory is a later phase.

## ADR-003: Google Flights fixture-only testing

- **Status:** Accepted
- **Context:** Hitting live Google Flights in CI is brittle and may violate automation expectations.
- **Decision:** Playwright and parser unit tests use **stored HTML fixtures** only. Manual human checks against live GF are optional and out of CI.
- **Consequences:** Fixtures must be updated when the adapter is revised.

## ADR-004: Fail closed on uncertain parse/match

- **Status:** Accepted
- **Context:** Misleading award prices are worse than no overlay.
- **Decision:** Low parse confidence -> no overlay. `POSSIBLE_MATCH` -> details panel only; never a definitive compact row badge price. Stale/unconfirmed -> never show as confirmed availability. Time tolerance alone is never sufficient for a match.
- **Consequences:** Coverage may be incomplete; trust is preserved.

## ADR-005: Domain language split

- **Status:** Accepted (2026-08-08)
- **Context:** Matching/CPP could live in Python (API) and/or TypeScript.
- **Decision:** Option 1 — keep domain logic in Python inside the FastAPI API; OpenAPI-generated TypeScript contracts for web and extension. No separate shared TypeScript domain package unless a real need emerges.
- **Rationale:** Matching, ranking, valuation, provider normalization, and alerts are backend concerns; Python fits scoring/data/orchestration; generated types prevent contract drift.
- **Consequences:** Extension/web consume API types; offline scoring in the extension is deferred.

## ADR-006: Default recommendation thresholds and match windows

- **Status:** Accepted (2026-08-08) as **configurable personal defaults**, not universal truths
- **Decision:**
  - Points likely better: estimated CPP >= **1.5** cents/pt
  - Cash likely better: estimated CPP <= **1.0** cents/pt
  - Compare manually: estimated CPP > 1.0 and < 1.5 cents/pt
  - Default to **compare manually** whenever cash price, taxes/fees, award inventory, or itinerary matching is uncertain
  - Show all CPP inputs and formula in UI; label every result as an **estimate**, not savings
  - Thresholds stored in user preferences/config; per transfer currency/program later; MVP = global personal defaults
  - Match windows: **+/- 30 minutes** when exact operating flight number matches; **+/- 60 minutes** when no flight number but route, date, cabin, and segment structure match
  - Never treat time tolerance alone as a match
  - Airport sequence, date, cabin, or segment-count mismatch fails MATCHED (may be POSSIBLE_MATCH only when explicitly classified)
  - POSSIBLE_MATCH never shows a definitive award price in the compact Google Flights row badge

## ADR-007: Local API authentication

- **Status:** Accepted (2026-08-08)
- **Decision:**
  - Default bind `127.0.0.1`
  - `API_TOKEN` optional for strictly loopback local development
  - Implement `API_TOKEN` support from the beginning
  - **Require** `API_TOKEN` if bind host changes from `127.0.0.1`, if a non-loopback origin is configured, or if a future remote deployment mode is enabled
  - Never expose on `0.0.0.0` by default
  - CORS allowlist: extension origin and local web-app origin only

## ADR-008: Extension UI surface

- **Status:** Accepted (2026-08-08)
- **Decision:** Chrome **Side Panel** is the primary detailed experience. Compact non-invasive row badge; badge click opens/focuses side panel with full details. Popup only as fallback for platform constraints. Do **not** inject a large panel into the Google Flights page.

## ADR-009: points.me live integration

- **Status:** Rejected for MVP / Blocked
- **Context:** No official integration path on file (`PROVIDER_COMPLIANCE.md` B-PM-001).
- **Decision:** Do not implement live Mode C. Keep `PointsMeConnector` as interface + feature-flagged mock/stub only. No scraping, headless browsing, login automation, cookie access, credential storage, CAPTCHA handling, or rate-limit workarounds.
- **Revisit when:** Human provides authorized docs and approval.

## ADR-010: Binding and expose policy

- **Status:** Accepted
- **Context:** LAN exposure increases attack surface.
- **Decision:** Default bind `127.0.0.1`. Non-loopback bind requires explicit env override, requires `API_TOKEN`, and warning in UI/docs. No cloud deploy without separate approval.

## ADR-011: Resource-oriented search API with ephemeral jobs

- **Status:** Accepted (2026-08-08, P2-T1)
- **Decision:** Use `POST /v1/searches`, `GET /v1/searches/{id}`, `GET /v1/searches/{id}/results`. P2-T1 completes synchronously via MockAwardProvider but returns search IDs and statuses (`COMPLETED` / `NO_RESULTS` / `FAILED`) suitable for future async jobs. State is in-memory only until Postgres persistence. Optional `Idempotency-Key` header is documented; keys are process-local.

## ADR-012: OpenAPI hand-sync until codegen

- **Status:** Accepted (temporary)
- **Decision:** Export FastAPI schema to `packages/contracts/openapi.json`; keep hand-maintained TS types; CI drift test compares path/schema sets. Full OpenAPI→TS generation is a later task recorded in LOOP_STATE.

## ADR-013: Explainable matcher scoring (P2-T2)

- **Status:** Accepted (2026-08-09)
- **Context:** ADR-006 defines windows; P2-T2 needs deterministic verdict rules.
- **Decision:**
  - Hard filters (any fail → `NO_MATCH`): OD airports, local travel date at origin, segment count, connecting-airport sequence, cabin (unless `cabin_flexible=true`).
  - Exact flight number + local dep Δ ≤ **30 min** → may be `MATCHED` (confidence ~0.9+).
  - Missing flight number + local dep Δ ≤ **60 min** → `POSSIBLE_MATCH` only; time proximity never yields `MATCHED`.
  - Exact flight number + local dep Δ > 30 min → `NO_MATCH`.
  - Codeshare: prefer **operating** carrier when known; record marketing differences in signals.
  - Arrival time is corroborating only (±60 soft bonus).
  - Offline airport TZ via `airportsdata`; unknown IATA → never `MATCHED` (fail closed to `POSSIBLE_MATCH` with explicit signal).
  - Local times for windows are derived from `dep_utc` + airport TZ when UTC is present.
- **API:** `POST /v1/matches` accepts host `NormalizedItinerary` + offers (no DOM).

## ADR-014: Expansion-upgrade overlay (reduced-fields MVP)

- **Status:** Accepted (2026-08-09, P3-T1)
- **Context:** Real GF fixtures show collapsed cards lack flight numbers; expanded cards expose flight#/aircraft as visible text. Spike CONDITIONAL-GO for reduced-fields overlay.
- **Decision:**
  - Content script may run only on Google Flights URL patterns.
  - Parse collapsed cards into host itineraries **without** flight numbers → badge may show **POSSIBLE_MATCH** only, labeled estimated (`~Nk pts … · est.`).
  - Detect native user expansion (never auto-expand / auto-click / scroll). Re-parse → if flight number regex is unambiguous, upgrade phase to `EXPANDED_PARSED` and allow **MATCHED** badge styling when the matcher agrees.
  - On any flight-number parse ambiguity, **downgrade** to collapsed posture; never guess.
  - `NO_MATCH` / `EXTRACTION_FAILURE` / API offline → render no per-card badge (fail closed). One global “API offline” chip is allowed.
  - Side panel is the details surface (ADR-008); CPP is computed client-side from GF cash + award taxes with ADR-006 thresholds; Amex paths are a static curated table with irreversibility warning.
- **Consequences:** Compact badges never claim confirmed awards without an expanded flight number. Host-page manipulation remains forbidden.

## ADR-015: seats.aero Partner API as the first live award provider (Mode D)

- **Status:** **Rejected** (2026-08-29). The Partner API requires a paid seats.aero Pro plan, and the project owner has ruled out paid subscriptions and memberships. Recorded in full because the technical and compliance analysis stands if that constraint ever changes.
- **Context:** ADR-002 bars live award automation without an authorized path, and B-API-001 records that no licensed API had been selected. seats.aero publishes an official Partner API (`developers.seats.aero`) with documented authentication, quotas, and terms. Unlike points.me, this is a vendor-sanctioned machine interface, so it can satisfy the Mode D slot rather than the forbidden scraping path.
- **Terms as documented by the vendor (2026-08-29):**
  - Pro subscribers may generate a personal key (`pro_…`) in account settings; commercial use requires a separate written agreement.
  - Auth is a `Partner-Authorization` header. An OAuth2 "Login with seats.aero" flow also exists for consumer apps.
  - Quota is **1,000 requests/day**, reset at midnight UTC, shared across a user's personal key and any connected OAuth apps.
  - Vendor may restrict access by geography or at its discretion.
- **Decision:** Implement `SeatsAeroProvider` behind `PROVIDERS_SEATSAERO_ENABLED` (default `false`), subject to:
  - **Key never leaves the local API service.** It is read from env/keychain, is never sent to the extension, never embedded in the bundle, and never reachable from page context. The content script continues to talk only to `127.0.0.1:8791`.
  - **Personal, non-commercial use only** under the Pro key. Commercial use stays blocked pending a written agreement.
  - **Quota is enforced locally**, not just remembered: a hard daily counter well under 1,000, plus the existing search/match caching, so an overlay bug cannot burn the user's shared allowance.
  - **Fail closed** on 401/403/429 and on quota exhaustion: surface provider-unavailable and fall back to mock/manual. No retries that evade limits, no key rotation loops, no alternate transports.
  - **Verification honesty:** seats.aero returns cached availability. Offers map to `ESTIMATED`/`CACHED`, never `CONFIRMED`, and ADR-004/ADR-013 fail-closed matching is unchanged. A live provider does not relax the ADR-014 rule that collapsed rows show `POSSIBLE_MATCH` only.
  - **Data minimization:** only route, date, cabin, and passenger count go to the vendor. No host page HTML, no Google cookies, no user identifiers.
  - **Redaction:** the key is masked in logs, diagnostics, and `POST /v1/client-logs`.
- **Consequences:** B-API-001 stays open; no live award feed. Award data comes from the mock provider (synthetic, development only) and manual import (Mode B), which is the only zero-cost path to real inventory.
- **Revisit when:** the owner is willing to hold a paid Pro plan, or seats.aero offers a free tier.

## ADR-016: point.me remains blocked (no official integration path)

- **Status:** Accepted (2026-08-29) — supersedes the "revisit" note on ADR-009 with current evidence
- **Context:** Re-checked on 2026-08-29 at the user's request. point.me publishes **no public, partner, or developer API**. Its only integrations are private embedded deals (Gateway) sold to financial institutions and loyalty programs; the Amex and Bilt experiences are issuer-embedded, not developer-accessible. A personal point.me subscription conveys no machine-integration right.
- **Decision:** B-PM-001 stands. Live Mode C remains rejected. Specifically, the community approach of reading the browser session cookie and exchanging it for a token is **forbidden** here: it is exactly the cookie reuse and authenticated-session automation barred by `PROVIDER_COMPLIANCE.md` §4 and ADR-009, regardless of whether the user holds a valid subscription.
- **Alternative offered:** award coverage comes from seats.aero (ADR-015) and manual import (Mode B), which accepts user-exported data the user is entitled to.
- **Revisit when:** point.me publishes a developer API, or the user obtains written authorization from point.me.

## ADR-017: Round-trip overlay is outbound-only

- **Status:** Accepted (2026-08-30)
- **Context:** Google Flights round-trip results show outbound cards first. Each card's cash is a **round-trip total**, not an outbound fare. There is no captured live RT fixture (ADR-003 forbids automated capture), and combining one-way award points with RT cash would invent a CPP.
- **Decision:**
  - Detect round-trip from search controls only (filled Return input or selected trip-type), not page body text.
  - Match and badge **outbound** cards against a one-way award search for the outbound date. Do not stay idle.
  - Set `cashPrice` to `null` on the side-panel bundle so CPP is not computed from a RT total.
  - Log `round_trip_outbound_only` once per page. Do not log `round_trip_skipped`.
  - Return-leg matching and combined RT award pricing stay out of scope until a human-captured RT fixture exists and a return-leg UI is designed.
- **Consequences:** Users see outbound award estimates on RT searches. They are not told a cents-per-point figure. Combined outbound+return award shopping is still a later task.

---

## Decision log index

| ID | Title | Status |
|----|-------|--------|
| ADR-001 | Modular monolith | Accepted |
| ADR-002 | No live award automation in MVP | Accepted |
| ADR-003 | Fixture-only GF tests | Accepted |
| ADR-004 | Fail closed | Accepted |
| ADR-005 | Domain in Python + OpenAPI TS types | Accepted |
| ADR-006 | CPP thresholds + match windows | Accepted (configurable defaults) |
| ADR-007 | Local API auth / token rules | Accepted |
| ADR-008 | Side Panel primary details UI | Accepted |
| ADR-009 | points.me live | Rejected/Blocked |
| ADR-010 | Bind 127.0.0.1 | Accepted |
| ADR-011 | `/v1/searches` ephemeral jobs | Accepted |
| ADR-012 | OpenAPI hand-sync until codegen | Accepted (temporary) |
| ADR-013 | Explainable matcher scoring | Accepted |
| ADR-014 | Expansion-upgrade reduced-fields overlay | Accepted |
| ADR-015 | seats.aero Partner API as first live provider | Rejected (paid plan required) |
| ADR-016 | point.me stays blocked (no official API) | Accepted |
| ADR-017 | Round-trip overlay is outbound-only | Accepted |
