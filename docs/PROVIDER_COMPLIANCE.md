# Provider & Host Compliance Matrix

**Status:** Phase 0 (design); provider matrix revisited 2026-08-29 for P5-T0  
**Last updated:** 2026-08-29  
**Rule:** If blocked by API access, auth, or terms, implement a compliant adapter interface + deterministic mock and **record the blocker**. Never bypass protections or automate credentials.

## 1. Principles

1. User may use their own signed-in accounts **manually**.
2. This project must **not** share passwords, bypass CAPTCHAs/bot defenses, evade rate limits, automate checkout, or violate third-party terms.
3. Live integrations require a written authorization/terms review (ADR in `DECISIONS.md`) before implementation beyond mock/interface.
4. Default posture for uncertain legality or missing official API: **mock + manual import only**.

## 2. Host matrix

| Host | Status | Permission model | Allowed automation | Blockers / notes |
|------|--------|------------------|--------------------|------------------|
| Google Flights | **MVP** | Content script on allowlisted URL patterns; parse **visible** DOM only | MutationObserver + local extract; no price rewrite; no link hijack | DOM may change → fail closed; CI uses **static fixtures only**; live Google Flights not hit in CI |
| Airline sites | Deferred | Explicit per-airline review | User-pasted results or official APIs only | Terms TBD per airline |
| Other OTAs / search sites | Deferred | Compatibility + terms review required | Same as above | No scraping until ADR approved |

### Google Flights specific rules

| Allowed | Forbidden |
|---------|-----------|
| Read visible itinerary fields on the user’s current results | Automated login to Google |
| Inject isolated badge/panel near results | Alter native cash prices |
| Open booking URLs in new tab (user-initiated click) | Hijack clicks / silent navigation |
| Fixture-based parser tests | Headless crawling of live Google Flights in CI or production loops |
| Local sanitized diagnostics on parse failure | Exfiltrating page HTML with PII to remote servers |
| HTML fixtures scrubbed of account names, emails, cookies | Committing live session HTML, Authorization headers, or personal identifiers |

### Fixture hygiene

When capturing Google Flights (or other host) HTML for tests:

1. Use throwaway/search-only sessions; prefer synthetic or redacted prices if needed for demos.
2. Strip cookies, localStorage dumps, and personal account chrome before commit.
3. Document fixture source date and adapter version in a sibling `*.meta.json`.
4. Never commit `.env`, API tokens, or exported award CSVs that contain account numbers.

## 3. Award data provider matrix

| Provider mode | Code ID | Live data? | Auth | MVP deliverable | Compliance status |
|---------------|---------|------------|------|-----------------|-------------------|
| Mock award provider | A | Synthetic | None | **Full implementation** | Approved for all environments |
| Manual import (JSON/CSV) | B | User-supplied | None | Import API + validation | User responsible for source legality; we store user-owned imports only |
| points.me | C | **Blocked for live** | Would require official/authorized path | Interface + feature flag + consent UX + **mock only** | **Blocked:** no public/partner/developer API; Gateway is a private B2B embed for issuers (re-verified 2026-08-29, ADR-016) |
| seats.aero Partner API | D | **Candidate — pending approval** | Personal Pro key (`Partner-Authorization`), env/keychain only | Adapter behind `PROVIDERS_SEATSAERO_ENABLED=false` | Official documented API; Pro key is **non-commercial personal use**, 1,000 req/day shared quota, vendor may geo-restrict. See ADR-015 |
| Official / licensed award API (other) | D | Future | API keys via env/keychain | Adapter **template** only | Pending vendor selection + contract |
| Amex Membership Rewards | Transfer rules reference data | Static/user-maintained tables or licensed feed | None for static; never Amex login | Transfer rule tables with `observedAt` / source | **No** Amex credential automation; user verifies in Amex UI before transfer |
| Airline award engines | Future | Official API or manual | Per airline | Deferred | Per-airline ADR required |

## 4. points.me (Mode C) — current position

**Known user context:** Personal points.me subscription via Amex Membership Rewards.

**Project position:**

- Design `PointsMeConnector` protocol and feature flag `PROVIDERS_POINTSME_ENABLED` (default `false`).
- Ship mock responses shaped like expected offers for UI/matching tests.
- Require explicit local consent screen before any future live mode.
- **Do not** implement browser automation against points.me, cookie reuse, or password storage.
- **Blocker recorded:** No official/authorized machine-integration path documented for this repo as of 2026-08-07.

**Re-verified 2026-08-29.** point.me still publishes no public, partner, or developer API. Its Gateway product is a private B2B integration sold to banks and loyalty programs, and the Amex/Bilt experiences are issuer-embedded rather than developer-accessible. Community tooling works by reading the browser session cookie and exchanging it for a token; that is precisely the cookie reuse and authenticated-session automation forbidden above, and holding a paid subscription does not change it. Blocker stands (ADR-016).

## 5. Amex transfer path display

Allowed without Amex login automation:

- Display transfer partners, ratios, and known bonuses from **timestamped, attributable** local datasets (manual curation or licensed feed).
- Label data freshness and source.
- Warn that transfers are generally irreversible.

Forbidden:

- Automating Amex login, transfer initiation, or scraping Amex authenticated pages.

## 6. Data minimization (outbound)

Extension → local API may send:

- Normalized airports, times, carriers, flight numbers, stops, cabin, passenger count, cash price/currency, host id, client version.

Must **not** send:

- Google cookies / auth tokens  
- Full page HTML of authenticated sessions  
- Passwords, MFA codes  
- Payment instruments  
- Unrelated browsing history  

## 7. Rate limits & abuse

| Actor | Policy |
|-------|--------|
| Extension → local API | Client-side debounce + server rate limit (Redis) |
| Local API → future remote providers | Respect provider quotas; exponential backoff; no evasion |
| CI | Fixture-only; no live provider calls |

## 8. Consent & feature flags

| Flag / control | Default | Meaning |
|----------------|---------|---------|
| Privacy acknowledgment | Required before first search | User saw collection disclosure |
| `PROVIDERS_MOCK_ENABLED` | `true` | Mock provider |
| `PROVIDERS_MANUAL_IMPORT_ENABLED` | `true` | Manual import |
| `PROVIDERS_POINTSME_ENABLED` | `false` | Live points.me (blocked; ADR-009 / ADR-016) |
| `PROVIDERS_SEATSAERO_ENABLED` | `false` | seats.aero Partner API (ADR-015; needs approval + key) |
| `PROVIDERS_OFFICIAL_API_ENABLED` | `false` | Licensed API |

## 9. Review checklist (before enabling any live provider)

- [ ] Written terms / authorization summary attached to ADR  
- [ ] Threat model section updated for that provider  
- [ ] Secrets via env/keychain only  
- [ ] Consent UX implemented and tested  
- [ ] Logging redaction verified  
- [ ] Fail closed on auth/rate-limit/CAPTCHA responses (surface error; do not bypass)  
- [ ] Human explicit approval recorded in `LOOP_STATE.md`  

## 10. Blocker register

| ID | Blocker | Impact | Workaround in-repo | Owner |
|----|---------|--------|--------------------|-------|
| B-PM-001 | No documented official points.me integration path | No live Mode C | Interface + mock + flag | Human + lead |
| B-GF-001 | Google Flights DOM is proprietary and may change | Parser breakage | Fail closed + fixtures + adapter version | Engineering |
| B-API-001 | No licensed award API selected | No live Mode D | Adapter template + mock/manual | Human |
| B-SA-001 | seats.aero Pro key is non-commercial and quota-limited (1,000/day, geo-restricted at vendor discretion) | Live Mode D limited to personal use; commercial needs written agreement | Local daily cap + cache + fail closed; flag default off | Human |

Update this register whenever a blocker is cleared or a new one appears.
