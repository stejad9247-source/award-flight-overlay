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
| P0-T7 | Independent doc review | Gaps fixed; Phase 0 report delivered; **human approval** to enter Phase 1 | `[x]` review done; awaiting human approval |

**Phase 0 stop condition:** Human explicitly approves Phase 0 plan and Phase 1 first task.

---

## Phase 1 — Foundation (proposed after approval)

| ID | Task | Acceptance criteria |
|----|------|---------------------|
| **P1-T1** | **Scaffold monorepo + local infra** | pnpm/Turborepo workspace; `services/api` FastAPI `GET /health` on `127.0.0.1`; Docker Compose Postgres+Redis healthy; `.env.example` (no secrets); root README with run steps; CI workflow runs lint/typecheck/pytest smoke; pre-commit or script stubs |
| P1-T2 | Shared contracts package | OpenAPI/Pydantic (or JSON Schema) for core models listed in PRODUCT §10; generated or hand-synced TS types compile under `strict` |
| P1-T3 | Domain fixtures + MockAwardProvider | Deterministic mock returns fixed awards for fixture itineraries; pytest proves idempotent/deterministic output |
| P1-T4 | Env validation | Invalid/missing env fails fast with clear errors; bind defaults to loopback |
| P1-T5 | ManualImportProvider stub | Accepts validated JSON sample into store (or in-memory for scaffold); rejects credential-like fields |
| P1-T6 | Docs: RUNBOOK draft | How to start Compose + API + (later) web/extension |

**Phase 1 objective stop condition:**

1. `docker compose up` yields healthy Postgres + Redis.  
2. `GET http://127.0.0.1:<port>/health` returns ok JSON.  
3. MockAwardProvider unit tests pass (≥1 deterministic search fixture).  
4. CI green on PR/push for lint + typecheck + unit tests.  
5. No secrets in git; `.env.example` documented.  
6. `LOOP_STATE.md` updated; reviewer finds no critical/high issues on the scaffold.  
7. **No** Google Flights parser, **no** live providers, **no** extension UI beyond optional empty shell if needed for workspace layout.

---

## Phase 2 — Core backend

| ID | Task | Acceptance criteria |
|----|------|---------------------|
| P2-T1 | Itinerary normalization | Golden tests: raw → `NormalizedItinerary` |
| P2-T2 | Matcher + explanations | Tests for MATCHED / POSSIBLE_MATCH / NO_MATCH; reasons persisted |
| P2-T3 | CPP + recommendation | Formula tests; explanation strings; no calc when incomparable |
| P2-T4 | `POST /v1/search` | OpenAPI documented; contract tests |
| P2-T5 | Cache + rate limit | Redis TTL behavior tested with fakeredis or Compose |
| P2-T6 | Export/delete hooks | Endpoints wipe/export user-owned data |

---

## Phase 3 — Google Flights extension

| ID | Task | Acceptance criteria |
|----|------|---------------------|
| P3-T1 | MV3 shell + permissions | Manifest host allowlist only GF patterns; privacy page |
| P3-T2 | GF parser + fixtures | Vitest against stored HTML; fail-closed cases |
| P3-T3 | Local API client | Talks to configured loopback only |
| P3-T4 | Badge + details panel | MATCHED badge; POSSIBLE_MATCH details-only; a11y basics |
| P3-T5 | Playwright fixture flow | End-to-end on static page; no live GF |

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
| P5-T0 | Compliance ADR + threat model update | Human approval recorded |
| P5-T1 | One official/licensed adapter **or** keep mock/manual | Live calls only if P5-T0 done; else document blocker |

---

## Phase 6 — Alerts and hardening

| ID | Task | Acceptance criteria |
|----|------|---------------------|
| P6-T1 | Alerts on stored/authorized data | Opt-in; no credential use |
| P6-T2 | Security + a11y + performance review | Checklist signed in LOOP_STATE |
| P6-T3 | Cache/error hardening | Chaos tests for provider timeouts |

---

## Explicitly not scheduled

- Stealth automation, CAPTCHA solving, credential storage  
- Chrome Web Store publish  
- Cloud multi-tenant deploy  
- Live points.me until B-PM-001 cleared  

---

## Suggested first Phase 1 slice (for approval)

**P1-T1 — Scaffold monorepo + local infra** (see acceptance criteria above).  
Do **not** start until Phase 0 is explicitly approved.
