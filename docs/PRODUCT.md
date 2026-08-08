# Product Requirements — Award Flight Overlay

**Status:** Phase 0 (design)  
**Last updated:** 2026-08-07  
**Audience:** Owner (personal use), implementers, reviewers

## 1. Vision

A personal, **local-first** flight value assistant: a Chrome Extension plus companion web/backend that shows **cash fares** and **eligible points/miles options** beside matching itineraries on Google Flights (MVP host), so the user can decide whether to pay cash or transfer Amex Membership Rewards / use airline miles—without the product booking, transferring, or paying for them.

## 2. Primary user story (MVP)

When I search a route on Google Flights, the extension must:

1. Read the currently displayed **cash itinerary details** from the page (visible DOM only).
2. Send only **normalized itinerary metadata** to my local backend.
3. Query configured **award-data providers** through a provider-adapter layer.
4. **Match** award offers to the Google Flights itinerary with an explainable confidence score.
5. Display a **compact, non-invasive** award panel or result-row badge with value signals and a link to open the provider/airline booking page in a **new tab**.
6. Never claim booking availability is confirmed unless the provider explicitly confirms it for that exact itinerary and the result is sufficiently fresh.
7. Never execute bookings, transfers, payments, or account changes.

## 3. Goals

| ID | Goal |
|----|------|
| G1 | Side-by-side cash vs award comparison for matching Google Flights itineraries |
| G2 | Transparent cents-per-point (CPP) and plain-language recommendations |
| G3 | Amex MR → partner transfer path display when rules are current and attributable |
| G4 | Local-first: data and secrets stay on the user’s machine by default |
| G5 | Fail closed on uncertain parse/match; never mislead |
| G6 | Compliance-safe provider architecture (mock / manual import first) |

## 4. Non-goals (explicit)

| ID | Non-goal |
|----|----------|
| NG1 | Automated booking, checkout, seat hold, or payment |
| NG2 | Automated Amex / airline / points.me login, transfer, or account mutation |
| NG3 | Storing or transmitting third-party passwords, session cookies, or MFA codes |
| NG4 | CAPTCHA solving, bot-defense evasion, rate-limit evasion, stealth automation |
| NG5 | Broad host scraping of arbitrary websites without terms/compatibility review |
| NG6 | Claiming confirmed award inventory without provider confirmation + freshness |
| NG7 | Cloud multi-tenant SaaS, analytics by default, or selling user travel data |
| NG8 | Replacing Google Flights UI or altering native cash prices / hijacking links |

## 5. Supported hosts

### MVP

- **Google Flights only** (`google.com/travel/flights` and locale equivalents explicitly allowlisted in the extension manifest).

### Future (behind host-adapter interfaces; not MVP)

- Airline websites with user-provided cash or award search results.
- Other public flight-search sites **only after** explicit compatibility and terms review (documented in `PROVIDER_COMPLIANCE.md` / ADR).

## 6. Provider modes (MVP)

| Mode | ID | Implementation bar for MVP |
|------|----|----------------------------|
| Mock | A | Fully implemented deterministic local data for development and automated tests |
| Manual import | B | User pastes/imports award result JSON or CSV from a permitted source |
| Points.me connector | C | Interface + feature flag + local-only consent architecture + **mock only**, unless a documented official/authorized integration path exists |
| Official award API | D | Generic adapter template for future licensed APIs |

## 7. Functional requirements

### 7.1 Itinerary extraction (extension)

From the currently displayed Google Flights results, extract when visible:

- Origin / destination airports
- Departure / arrival local times and dates
- Operating / marketing airline where shown
- Flight numbers where shown
- Stops, duration, cabin, passenger count
- Displayed cash price and currency

**Rules:** Parse only what is visible. Use MutationObserver with debounce and cleanup. If the DOM changes and parsing is uncertain → show nothing for that row; surface a non-blocking “adapter needs update” state; log sanitized diagnostics locally.

### 7.2 Backend orchestration

- Accept normalized itinerary metadata only (no credentials, cookies, or HTML dumps of authenticated pages).
- Query configured providers via adapters.
- Match, score, compute CPP, produce recommendation explanation.
- Return results with provenance, freshness, and verification status.

### 7.3 Matching

Hard filter → segment/airport sequence → carrier/flight number → time windows → similarity score.

Outcomes:

- `MATCHED` — may show as row-level badge price
- `POSSIBLE_MATCH` — details panel only; never definitive row-level price
- `NO_MATCH` — no award overlay for that itinerary

Persist match-reason details for testing and debugging.

### 7.4 Award UI (extension)

Compact badge/panel showing:

- Lowest available award price (points + taxes/fees)
- Loyalty program
- Points/miles required
- Taxes/fees
- Transfer path from Amex MR (if applicable)
- Transfer ratio and transfer-bonus label (if known and current)
- Seat count (if known)
- Status: `CONFIRMED` | `CACHED` | `ESTIMATED` | `STALE` | `NOT_FOUND` (definitions below)
- Observed time / source freshness
- Cents-per-point (estimated value)
- Recommendation: “cash likely better” | “points likely better” | “compare manually”
- Button to open provider/airline booking page in a new tab

Accessibility: keyboard focusable, sufficient contrast, screen-reader labels.

#### Award verification status (normative)

| Status | Meaning | May show as “available”? |
|--------|---------|--------------------------|
| `CONFIRMED` | Provider explicitly confirmed this exact itinerary within freshness TTL | Yes, with timestamp |
| `CACHED` | Previously confirmed (or equivalent) result served from cache still inside TTL | Yes, labeled cached |
| `ESTIMATED` | Derived/estimated inventory or pricing; not live-confirmed | No — must say estimated |
| `STALE` | Past freshness TTL | No — must say stale; treat as informational only |
| `NOT_FOUND` | Provider searched and found no matching award | Show absence, not a fake price |

**Rule:** UI copy may use the word “confirmed” **only** for `CONFIRMED` (and carefully for fresh `CACHED` with “cached” label). Never for `ESTIMATED` / `STALE`.

### 7.5 Dashboard (companion web, post-extension MVP slice)

Local settings/preferences, manual award import, results explorer, comparisons, saved searches, privacy/deletion/export hooks. Phase 4 delivery; contracts and UX principles defined in Phase 0–1.

### 7.6 Alerts (later)

Alerts only against stored or authorized data. Phase 6. No spammy notifications without user opt-in.

## 8. Calculation rules

### Cents per point (CPP)

```
CPP = ((ComparableCashPrice - AwardTaxesFees) / AwardPoints) * 100
```

Rules:

- Calculate only when cash price and award points are both valid and comparable.
- Display formula inputs in the details view.
- Label “estimated value,” not “savings.”
- No opaque magic recommendation; explain in plain language.
- Amex transfer ratios/bonuses only when source data is current, timestamped, and attributable.
- Always warn: transfers are generally irreversible; re-check availability immediately before transferring.

### Recommendation heuristics (explainable)

Documented thresholds live in domain config (tunable; not hard-coded magic):

| Recommendation | Intended meaning (MVP default sketch) |
|----------------|----------------------------------------|
| Points likely better | CPP ≥ user preference threshold (default TBD: e.g. 1.5¢) and match is `MATCHED` with non-stale status |
| Cash likely better | CPP below a lower bound or taxes alone approach cash price |
| Compare manually | Borderline CPP, `POSSIBLE_MATCH`, missing data, or stale/estimated status |

Exact numeric defaults are an open decision (`DECISIONS.md`); UI must show the reason string either way.

## 9. Data & privacy requirements

- Never request, log, save, sync, or transmit points.me, Amex, airline, or Google credentials.
- Secrets from environment variables or OS keychain references only; never source control.
- Per-provider clear user consent for any connector.
- Extension communicates only with configured local backend URL or approved API origins.
- Minimum Chrome permissions; narrowly scoped host permissions.
- Privacy screen: exactly what is collected and transmitted.
- No analytics by default.
- Redact tokens, cookies, Authorization headers, and PII from logs.
- Deletion/export hooks for user-owned data.
- Threat model required before any authenticated integration (`THREAT_MODEL.md`).

## 10. Domain models (required)

Strongly typed models (names fixed for Phase 1 contracts):

`NormalizedItinerary`, `Segment`, `CashOffer`, `AwardOffer`, `AwardProgram`, `TransferCurrency`, `TransferPartner`, `TransferRule`, `DataProvider`, `DataProvenance`, `SearchRequest`, `SearchResult`, `MatchResult`, `BookingLink`, `UserPreference`, `Alert`.

Every `AwardOffer` must retain: provider ID/display name, `observedAt` UTC, freshness TTL, verification status, confidence 0.0–1.0, route/segments/cabin, points, taxes/fees, currency, seat count when known, booking/deep link, transfer compatibility, exact source metadata for display/debug.

## 11. Acceptance criteria (product-level MVP)

MVP is acceptably done when:

1. On a static Google Flights **fixture** page, the extension extracts itineraries and shows mock award overlays for `MATCHED` rows only.
2. Backend matching returns explainable reasons and confidence; unit tests cover hard filters and flight-number matches.
3. CPP and recommendation text are correct for fixture cash+award pairs.
4. Manual import can ingest a sample JSON/CSV and surface offers in the dashboard.
5. No credentials, cookies, or secrets in repo, logs (fixtures), or default configs.
6. Provider compliance matrix and threat model are current; Points.me remains mock/flagged unless authorized.
7. Lint, typecheck, unit tests, and CI pass; Playwright covers fixture flow only.
8. Independent reviewer finds no critical/high unresolved compliance or security issues.

## 12. Out-of-scope until human approval

- Publishing the Chrome Extension to the Web Store
- Deploying cloud infrastructure beyond local Docker Compose
- Accessing authenticated third-party APIs with real credentials
- Enabling Points.me or any live connector beyond mock
- Sending notifications or marketing emails

## 13. Glossary

| Term | Meaning |
|------|---------|
| Award | Flight priced in points/miles (+ often taxes/fees) |
| Cash itinerary | Google Flights (or host) displayed money fare for a specific routing |
| CPP | Estimated cents of cash value per loyalty point |
| Fail closed | Prefer no overlay over a wrong/misleading overlay |
| Local-first | Primary compute and storage on the user’s machine |
| Provenance | Who said what, when, with what freshness and verification |
