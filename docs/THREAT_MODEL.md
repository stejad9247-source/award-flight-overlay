# Threat Model — Award Flight Overlay

**Status:** Phase 0 (design) — **must be updated before any authenticated third-party integration**  
**Last updated:** 2026-08-07  
**Method:** Lightweight STRIDE + data-flow review for a personal local-first app

## 1. Assets

| Asset | Sensitivity | Notes |
|-------|-------------|-------|
| Travel itinerary metadata | Medium | Airports, dates, times, prices |
| Imported award data | Medium–High | May reflect personal award availability |
| User preferences / saved searches | Medium | Local habit/travel patterns |
| Local API token (if enabled) | High | Access to local API |
| Future provider API keys | Critical | Env/keychain only |
| Third-party credentials (Amex, points.me, Google, airlines) | Critical | **Out of scope — never stored** |
| Extension code / host permissions | Medium | Attack surface if compromised |

## 2. Actors

| Actor | Intent |
|-------|--------|
| Owner (legitimate user) | Use app locally |
| Malicious webpage / extension | Steal tokens, escalate permissions |
| Malware on host OS | Read local DB/Redis/env |
| Remote attacker on LAN | Probe loopback-misbound services |
| Compromised future provider | Poison award data / phishing deep links |
| Curious co-user of same machine | Read travel data without auth |

## 3. Trust boundaries

```mermaid
flowchart TB
  subgraph untrusted [Untrusted]
    gf[GoogleFlights_DOM]
    web_remote[FutureRemoteAPIs]
    other_ext[OtherExtensions]
  end
  subgraph local [Local trust zone]
    ext[Extension]
    api[API_127_0_0_1]
    pg[(Postgres)]
    redis[(Redis)]
    web[Next_localhost]
  end
  gf -->|"visible text only"| ext
  ext --> api
  web --> api
  api --> pg
  api --> redis
  api -.->|"future, consented"| web_remote
```

## 4. Data flows

| # | Flow | Data | Controls |
|---|------|------|----------|
| F1 | GF DOM → Extension | Visible itinerary fields | Parse allowlist; no credential fields |
| F2 | Extension → API | Normalized JSON | HTTPS optional on localhost; optional bearer token; schema validation |
| F3 | API → Providers | SearchRequest | Feature flags; consent; rate limits |
| F4 | API → Postgres/Redis | Offers, prefs, cache | Local Docker volumes; no cloud sync by default |
| F5 | UI → Booking URL | Deep link open | User click; new tab; show destination host |

## 5. STRIDE summary

| Category | Threat | Mitigation |
|----------|--------|------------|
| Spoofing | Fake “local” API on another host | Default bind `127.0.0.1`; configurable allowlist of origins; warn on non-loopback |
| Spoofing | Phishing booking deep links | Show full URL/host before navigation; prefer https; never auto-navigate |
| Tampering | Poisoned manual import | Schema validation; provenance `MANUAL_IMPORT`; no `CONFIRMED` status without provider confirmation |
| Tampering | Malicious extension message | Typed message protocol; ignore unknown message types |
| Repudiation | Unclear data source | Mandatory provenance + `observedAt` on awards |
| Info disclosure | Logs leak tokens/PII | Redaction middleware; no cookie logging; structured allowlisted fields |
| Info disclosure | Repo secrets | Env/keychain; pre-commit secret scan; `.env` gitignored |
| Denial of service | Rapid MutationObserver storms | Debounce; backpressure; API rate limits |
| Elevation | Over-broad Chrome permissions | Minimum host permissions; document any expansion in ADR |
| Elevation | Live provider without consent | Feature flags default off; consent gate |

## 6. Explicit non-threats (out of product scope)

We **do not** attempt to:

- Defeat Google / airline / points.me bot defenses
- Protect against a fully compromised OS (disk encryption is the user’s responsibility)
- Provide multi-tenant cloud isolation (MVP is personal local use)

## 7. Abuse cases (must fail closed)

| Abuse case | Required behavior |
|------------|-------------------|
| Parse confidence low | No badge price; optional “adapter needs update” |
| Match is `POSSIBLE_MATCH` | Details only; no definitive row price |
| Stale award cache | Status `STALE`; no “confirmed available” copy |
| Provider returns CAPTCHA / 401 / ToS error | Surface error; **do not** retry with evasion |
| User pastes credentials into import box | Reject; never persist password-like fields |

## 8. Privacy controls checklist

- [ ] Privacy screen lists exact fields transmitted  
- [ ] No analytics by default  
- [ ] Export endpoint for user-owned data  
- [ ] Delete endpoint wipes Postgres user tables + Redis keys for that profile  
- [ ] Extension storage clear action  
- [ ] Consent per provider  

## 9. Pre-auth-integration gate

Before implementing **any** authenticated third-party connector:

1. Update this document with provider-specific assets, flows, and STRIDE rows.  
2. Update `PROVIDER_COMPLIANCE.md` review checklist.  
3. Add ADR in `DECISIONS.md` with human approval.  
4. Prove secrets never enter git, logs, or client bundles.  
5. Stop and obtain **explicit human approval** before enabling the feature flag in a real environment.

## 10. Residual risks (accepted for MVP)

| Risk | Why accepted | Residual handling |
|------|--------------|-------------------|
| Google DOM change breaks parser | Unavoidable without official API | Fail closed + fixture updates |
| Manual import of inaccurate awards | User-sourced | Label provenance; never claim CONFIRMED |
| Local malware reads Docker volumes | Personal machine risk | Document in RUNBOOK later; optional disk encryption advice |
