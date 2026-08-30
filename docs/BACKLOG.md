# Task Backlog — Award Flight Overlay

Ordered by **risk reduction** and dependency order. Each task is acceptance-testable.  
**Phase 0 exit criterion:** Docs below are complete, reviewed, and human-approved before any Phase 1 code.

Legend: `[ ]` todo · `[~]` in progress · `[x]` done · `[!]` blocked

---

## Phase 0 — Design and guardrails

| ID | Task | Acceptance criteria | Status |
|----|------|---------------------|--------|
| P0-T1 | Product requirements & non-goals | `PRODUCT.md` covers MVP story, hosts, providers, CPP, privacy, acceptance | `[x]` |
| P0-T2 | Architecture | Monorepo layout, adapters, data stores, API sketch, CI gates | `[x]` |
| P0-T3 | Provider compliance matrix | Host/provider matrix, points.me blocker, consent flags, review checklist | `[x]` |
| P0-T4 | Threat model | Assets, flows, STRIDE, pre-auth gate, residual risks | `[x]` |
| P0-T5 | ADRs + open decisions | Accepted vs proposed ADRs; index | `[x]` |
| P0-T6 | Loop state + backlog | `LOOP_STATE.md` + this file current | `[x]` |
| P0-T7 | Independent doc review | Gaps fixed; Phase 0 report delivered; **human approval** to enter Phase 1 | `[x]` |

**Phase 0 stop condition:** Human explicitly approves Phase 0 plan and Phase 1 first task. **Met 2026-08-08.**

---

## Phase 1 — Foundation

| ID | Task | Acceptance criteria | Status |
|----|------|---------------------|--------|
| **P1-T1** | **Scaffold monorepo + local infra** | pnpm/Turborepo; FastAPI `/health`+`/ready` on `127.0.0.1:8791`; Compose Postgres+Redis; `.env.example`; CI; shells | `[x]` |
| P1-T2 | Shared contracts package | Hand stubs in `@afo/contracts` (OpenAPI gen later) | `[x]` minimal |
| P1-T3 | MockAwardProvider | Deterministic pytest coverage | `[x]` |
| P1-T4 | Env validation | Wildcard bind rejected; token required off-loopback | `[x]` |
| P1-T5 | ManualImportProvider stub | Capability + empty search | `[x]` stub |
| P1-T6 | RUNBOOK + local-development | Operator docs present | `[x]` |

**Phase 1 objective stop condition:** Met locally 2026-08-08 (CI green pending first Actions run after push).

---

## Phase 2 — Core backend

| ID | Task | Acceptance criteria | Status |
|----|------|---------------------|--------|
| **P2-T1** | `/v1/searches` + normalization + mock orchestration | Resource endpoints; deterministic mock; golden fixtures; OpenAPI; stub MatchResult; no live providers | `[x]` |
| **P2-T2** | Explainable matcher + offline airport TZ | Host `NormalizedItinerary` vs offers; ADR-006/013; TZ fail-closed; `POST /v1/matches` | `[x]` |
| **P2-T2.5** | Human fixture capture infrastructure | Dirs, meta schema, `pnpm fixtures:validate`, redaction scan, CI; **no live captures** | `[x]` infra |
| **P2-T3** | Google Flights DOM parse risk-spike | Spike report with real fixtures; CONDITIONAL-GO reduced-fields; Phase 3 UI gated on human review | `[x]` |
| P2-T4 | CPP + recommendation | Formula tests; explanation strings; no calc when incomparable | `[~]` client-side in P3-T1; API later |
| P2-T5 | Persist search jobs | Postgres-backed search/results; replace ephemeral store | `[ ]` Search jobs stay ephemeral (ADR-011). Imports/watches persist to `DATA_DIR` JSON |
| P2-T6 | Cache + rate limit | Redis TTL behavior tested with fakeredis or Compose | `[ ]` |
| P2-T7 | Export/delete hooks | Endpoints wipe/export user-owned data | `[x]` `/v1/account/export` + `DELETE /v1/account`; per-resource export/delete for imports and watches |
| P2-T8 | OpenAPI→TS codegen | Replace hand-sync; keep drift CI | `[ ]` |

---

## Phase 3 — Google Flights extension

| ID | Task | Acceptance criteria | Status |
|----|------|---------------------|--------|
| **P3-T1** | Reduced-fields overlay MVP | GF-only CS; observer; collapsed POSSIBLE_MATCH badges; expansion→MATCHED upgrade; side panel CPP+Amex static; fixture vitest+Playwright; MANUAL_TESTING; ADR-014 | `[x]` |
| P3-T2 | Parser/list robustness | Virtualized list + Best/Departing sections; round-trip strategy | `[~]` cache bounded; RT outbound-only overlay (ADR-017). Return-leg + combined CPP still need a captured RT fixture |
| P3-T3 | Local API client polish | Token header UX; offline resilience | `[ ]` (basic proxy in T1) |
| P3-T4 | Badge + details a11y | Keyboard/contrast pass | `[ ]` (basic in T1) |
| P3-T5 | Playwright fixture flow | Extended scenarios beyond T1 replay | `[~]` started in T1 |

---

## Phase 4 — Dashboard

| ID | Task | Acceptance criteria |
|----|------|---------------------|
| P4-T1 | Settings / preferences UI | Thresholds, provider toggles, consent |
| P4-T2 | Manual import UI | JSON/CSV upload + validation errors |
| P4-T3 | Results explorer | Compare cash vs award for saved searches |
| P4-T4 | RUNBOOK complete | Operator steps for daily local use |

---

## Phase 5 — Authorized provider integration

| ID | Task | Acceptance criteria |
|----|------|---------------------|
| P5-T0 | Compliance ADR + threat model update | `[x]` ADR-015 seats.aero **rejected** (paid plan); ADR-016 point.me **blocked** (no API). Decisions recorded 2026-08-29 |
| P5-T1 | One official/licensed adapter **or** keep mock/manual | `[x]` Outcome: **keep mock + manual import**. No live provider is reachable at zero cost (B-DATA-001) |

---

## Phase 6 — Alerts and hardening

| ID | Task | Acceptance criteria | Status |
|----|------|---------------------|--------|
| P6-T1 | Alerts on stored/authorized data | Opt-in; no credential use | `[x]` On-demand watchlist (`/v1/watches` + side panel). No background polling, no Chrome notifications. In-memory until P2-T5 |
| P6-T2 | Security + a11y + performance review | Checklist signed in LOOP_STATE | `[ ]` |
| P6-T3 | Cache/error hardening | Chaos tests for provider timeouts | `[ ]` |

---

## Explicitly not scheduled

- Stealth automation, CAPTCHA solving, credential storage  
- Chrome Web Store publish  
- Cloud multi-tenant deploy  
- Live points.me until B-PM-001 cleared (re-verified 2026-08-29: still no official API — ADR-016)  
- point.me via browser session cookies — forbidden regardless of subscription  

---

## Suggested first Phase 1 slice (for approval)

**P1-T1 — Scaffold monorepo + local infra** (see acceptance criteria above).  
Do **not** start until Phase 0 is explicitly approved.
