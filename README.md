# WARLORDS — Behavioral Fraud Intelligence V4.0

Synthetic-data banking fraud intelligence POC built for **Virtusa Jatayu Season 6** by **Team WARLORDS**.

> This application uses synthetic banking data only. It is not connected to any real banking system, moves no real money, and makes no claim of regulatory or security-standard compliance.

---

## 1. Overview

WARLORDS scores every outgoing bank transfer against the customer's own behavioural history, explains the score, links related entities, runs five cooperating agents, and gives fraud analysts a full investigation workspace. Four portals serve different roles:

| Portal | Audience | What it provides |
| --- | --- | --- |
| `/admin` | Platform administrators | Users and roles, active risk policy, audit trail, AI/model/system status, guarded demo reset |
| `/employee` | Bank fraud analysts | Fraud dashboard, transaction workspace, case queue, assignment, notes, verification, allow/reject/escalate, customer 360, reports and CSV export |
| `/manager` | Fraud escalation managers | Escalation inbox and notifications, plain-language "why this was flagged", accept (block) / decline (release) / investigate decisions with audited rationale |
| `/customer` | Retail customers | Balances, simulated transfers, activity with status, security alerts, verification responses, private behavioural insights |

The UI is a dark, premium console built with Next.js 14, React, TypeScript, Tailwind, Framer Motion, Recharts, React Flow and Lucide. The backend is FastAPI + SQLAlchemy with JWT HttpOnly cookie sessions, RBAC, audit logging and structured errors.

---

## 2. Problem and approach

Traditional rules flag single transactions. This POC asks a different question: **does this transfer look like this customer?** It builds a robust per-customer baseline, evaluates six weighted signals over rolling windows, adds an unsupervised ML anomaly signal and a network signal, then uses agents to assemble evidence and a recommendation. Detection is deterministic and testable; any optional LLM layer is evidence-only and can never disable or replace detection.

Key design choices:

- **Explainability first** — every score decomposes into weighted signals and an evidence ledger with raw value, baseline, normalized score and contribution.
- **Customer-aware baselines** — median/MAD/p95 amounts, active-day rate, hourly and daily p95, busy hours, known beneficiaries/devices, plus a data-quality assessment.
- **Humans decide** — agents recommend; a bank employee must allow, reject or escalate. Customer confirmation never overrides analyst authority.
- **Fail safe** — missing data degrades confidence and quality labels instead of silently scoring low; ML failure falls back to the deterministic engine.

---

## 3. Architecture

```
frontend/  Next.js 14 App Router (Vercel-ready, /api/* rewrite proxy)
   app/(marketing)        landing + four login experiences
   app/admin|employee|manager|customer
   components/            design system, charts, network graph, agent pipeline
   middleware.ts          cookie-presence redirect for portal routes
backend/   FastAPI service
   app/routers/           auth, admin, employee, customer, risk, ai, monitoring
   app/services/          baseline, risk_engine, ml, network, activity,
                          policy, audit, llm, seed
   app/agents/            orchestrator + five agents
   app/models.py          18 entities
   alembic/               initial migration
   tests/                 pytest suite
render.yaml               API + managed PostgreSQL blueprint
```

Request flow: browser → Next middleware (portal guard) → Next rewrite `/api/*` → FastAPI → SQLAlchemy. Auth uses an HttpOnly cookie (`warlords_session`) plus an Origin check on unsafe methods; CORS is restricted to configured origins.

---

## 4. Feature tour

### Admin
- Overview KPIs, daily volume/flagged series, policy and model status, recent audit activity.
- People and roles: create users, change roles/status, guarded against privilege escalation patterns.
- Risk policy: versioned weights, thresholds and rule floors with activation history.
- Audit trail: filterable, actor-attributed events.
- AI and model: agent health, recent runs, run inspector, ML model metrics, LLM status.
- Demo reset requires an explicit confirmation string; disabled by configuration if needed.

### Bank employee
- Overview: volume, risk distribution, flagged queue, workload, shortcuts.
- Transactions: search and filters (risk band, status, date, amount, sort), pagination, detail workspace with:
  - risk gauge, ML/network scores, confidence and data quality,
  - six weighted signal bars, escalation rules with positive contributions, full evidence ledger,
  - five agent executions with summaries, React Flow network graph, customer history.
  - actions: run investigation, open case.
- Cases: queue filters, mine toggle, priority/risk, detail workspace with assign, immutable notes, customer verification request, escalation, allow/reject with audited rationale and customer-visible message.
- Customers: book of business, baseline strength, network exposure, debit sparkline, history, beneficiaries, linked cases.
- Reports: 7/14/30/90-day aggregates, risk and case distributions, workload, top high-risk transactions, CSV export.

### Customer
- Overview: balance (hide/show), spending rhythm, recent activity with "under review", pending verification banner.
- Send money: saved or new recipient, amount presets, synthetic-only notice, result screen for completed or held transfers.
- Activity: paginated history with status, security note, report-unauthorized dialog.
- Security alerts: pending confirmations, respond yes/no, alerts and reviews, verification history, safety guidance.
- Insights: median/p95, 30-day comparison, typical hours, privacy explanation, tips. Internal investigation details are never exposed.

---

## 5. Fraud intelligence pipeline

**Risk engine (0–100).** Configurable weights: frequency 25, amount 20, count 20, cumulative 15, beneficiary 10, time 10. Bands: low 0–34, medium 35–69, high 70–89, critical 90–100. Rolling windows: 10 min, 30 min, 1 h, 24 h. Deterministic escalation floors cover bursts, cumulative spend, large unusual amounts, new beneficiaries, account takeover and velocity; network and prior-fraud boosts are capped and additive. Every assessment persists feature scores, weights, explanations, baseline snapshot, confidence, data quality and evidence rows.

**Baselines.** Robust statistics (median/MAD/p95) over the customer's prior debits, with insufficient/limited/strong quality labels, a 120-minute quarantine so a fresh burst cannot poison its own baseline, and as-of semantics for historical scoring.

**ML.** Scikit-learn Isolation Forest with StandardScaler over customer-aware features, joblib artifact and model-version metrics. The ML signal can add a capped +5 or +8 boost but never overrides verified evidence; if the artifact is unavailable the engine continues deterministically.

**Network.** NetworkX graph over customers, accounts, beneficiaries, devices, IPs and transactions. Detects shared devices across customers, mule-like beneficiary fan-in and cycles; exposes a React-Flow-ready graph plus flags.

**Agents.** Orchestrated sequence: Transaction Monitoring → Behavioural Analysis → Network Intelligence → risk assessment → Fraud Investigation → Decision Support. Each execution records status, attempt, latency, summary and output with retries and timeout. A 10-minute duplicate guard prevents re-running the same pipeline. Decision Support recommends; it never auto-resolves. Optional LLM output is treated as supporting text only.

---

## 6. Data model and synthetic data

18 entities: Role, User, CustomerProfile, BankAccount, Beneficiary, BehaviouralProfile, Transaction, RiskAssessment, RiskEvidence, RiskPolicyVersion, FraudCase, CaseAssignment, InvestigationNote, CustomerVerification, AgentExecution, AgentFinding, ModelVersion, AuditLog.

Seeding creates 12 customers with 90 days of history, 12 primary demo scenarios and supporting context transactions:

1. normal purchase
2. large unusual amount
3. high-frequency burst
4. same-amount burst
5. different-amount burst
6. new beneficiary
7. odd-hour transfer
8. cumulative spend anomaly
9. account takeover pattern
10. shared-device link (with context transactions)
11. mule-network fan-in (with context transactions)
12. normal high-value transfer

References and scenario rows are synthetic. Demo numbers such as model metrics are illustrative for this dataset only.

---

## 7. API reference

All routes are under `/api`. Authentication is cookie-based; customer routes scope every query to the authenticated customer.

| Area | Routes |
| --- | --- |
| Auth | `POST /auth/login`, `POST /auth/logout`, `GET /auth/me` |
| Admin | `GET /admin/overview`, `GET/POST /admin/users`, `PATCH /admin/users/{id}`, `GET /admin/audit`, `GET/PUT /admin/risk-policies`, `POST /admin/demo/reset` |
| Employee | `GET /employee/overview`, `GET /employee/transactions[/{id}]`, `GET/POST /employee/cases`, `GET /employee/cases/{id}`, `POST /employee/cases/{id}/assign|notes|review|escalate|request-verification`, `GET /employee/customers[/{id}]`, `GET /employee/reports/summary`, `GET /employee/reports/export` |
| Manager | `GET /manager/overview`, `GET /manager/notifications`, `GET /manager/escalations[/{id}]`, `POST /manager/escalations/{id}/decision` (`accept`, `decline`, `investigate`) |
| Customer | `GET /customer/profile|transactions|alerts|verifications|beneficiaries|insights`, `POST /customer/transfers`, `POST /customer/report-unauthorized`, `POST /customer/verifications/respond`, `POST/DELETE /customer/beneficiaries` |
| Risk/AI | `POST /risk/assess`, `GET /risk/transactions/{id}`, `GET /risk/customers/{id}/profile`, `GET /risk/policy`, `POST /ai/investigate/{id}`, `GET /ai/investigations/{run_id}`, `GET /ai/agents/status` |
| Ops | `GET /health`, `GET /public/overview`, `GET /metrics` |

Interactive OpenAPI docs are available at `/docs` when the backend is running.

---

## 8. Security and access control

- Argon2id password hashing; no plaintext passwords stored.
- JWT in HttpOnly cookie; Origin check on POST/PUT/PATCH/DELETE; CORS allow-list.
- Middleware redirects unauthenticated portal visits; backend dependency checks role on every route.
- Customer isolation enforced in queries; serializers strip internal investigation fields from customer-facing payloads.
- Login rate limiting (in-process sliding window) and audit logging for security-sensitive actions.
- Security headers: `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`.
- Structured server logs; unhandled exceptions return a generic message without stack traces.
- Demo reset requires `{"confirm": "RESET DEMO DATA"}` and can be disabled via `DEMO_RESET_ENABLED=false`.

This is a POC. It has not undergone a penetration test, formal threat model review, or compliance certification.

---

## 9. Local setup

Requirements: Python 3.12+, Node 20+.

Backend:

```bash
cd backend
python -m venv .venv
.venv/Scripts/pip install -r requirements.txt      # Windows
# source .venv/bin/activate && pip install -r requirements.txt   # macOS/Linux
cp .env.example .env                                # set a real JWT_SECRET
.venv/Scripts/python -m alembic upgrade head
.venv/Scripts/python -m uvicorn app.main:app --reload --port 8000
```

The app also creates tables on startup in development and seeds only when the database is empty.

Frontend:

```bash
cd frontend
npm install
cp .env.example .env.local
npm run dev
```

Open http://localhost:3000.

### Demo credentials

| Role | Username | Password |
| --- | --- | --- |
| Admin | `admin` | `Admin@123` |
| Employee | `employee01` | `Bank@123` |
| Employee | `employee02` | `Bank@456` |
| Manager | `manager01` | `Manage@123` |
| Customer | `customer01` | `User@123` |
| Customer | `customer02` | `User@456` |
| Customer | `customer03` | `User@789` |
| Customers 04–12 | `customer04` … `customer12` | `User@123` |

### Reset demo data

```bash
cd backend
.venv/Scripts/python -m app.cli
```

Or, authenticated as admin: `POST /api/admin/demo/reset` with `{"confirm": "RESET DEMO DATA"}`.

---

## 10. Testing and verification evidence

Actually executed in this build:

- `pytest -q` → **46 passed** (auth, RBAC and customer isolation, risk engine, agents, cases, manager escalation workflow, admin).
- `npm run typecheck` → passed.
- `npm run build` → passed, 19 routes compiled.
- Live browser verification (desktop Chromium automation) across:
  - landing and all three login experiences;
  - admin dashboard, users, policies, audit, system, run inspector;
  - employee overview, transaction list and detail (evidence, signals, agents, network, history), case queue and case detail actions (assign, note, escalate, allow), verification request, customers list/profile, reports and CSV response headers;
  - customer dashboard, alerts (approve verification), activity, insights, and a simulated held transfer result.

Not exercised through the browser UI in this environment: submitting a brand-new-beneficiary transfer and filing a dispute — the automation safety classifier blocks irreversible-looking financial actions. Both endpoints are implemented; dispute reporting is covered by automated tests, and the transfer pipeline was executed live for a saved-beneficiary transfer.

Mobile layouts are implemented with responsive Tailwind breakpoints but were not screenshot-verified because the automation browser exposed a 0×0 viewport.

---

## 11. Demo walkthrough

1. Sign in as `employee01`, open the dashboard and the highest-risk transaction. Walk through weighted signals, evidence ledger, ML/network scores, agent summaries and the network graph.
2. Open the linked case, assign it, add a note, request verification, then allow or escalate with a rationale.
3. Sign in as the matching customer from the alerts page (`customer03` for the burst scenarios), complete verification, and re-check the case in the employee portal.
4. Send a transfer as a customer and observe the held result screen when the pattern is unusual.
5. Review the customer's insights page to confirm only non-sensitive behavioural summaries are exposed.
6. Check admin audit trail and the active policy version.
7. Reset demo data from the admin API or CLI before the next run.

---

## 12. Deployment

**Backend (Render + managed PostgreSQL).** `render.yaml` defines a Python web service and database. Set `ALLOWED_ORIGINS` and `FRONTEND_ORIGIN` to the deployed frontend URL. The start command runs `alembic upgrade head` before Uvicorn. Use `COOKIE_SECURE=true` and `COOKIE_SAMESITE=none` for cross-site cookies, and set a generated `JWT_SECRET`.

**Frontend (Vercel).** Import the repository with `frontend` as the project root. Set `BACKEND_URL` to the Render API origin and `SESSION_COOKIE_NAME=warlords_session`. `vercel.json` declares the Next.js framework; the existing rewrite proxies `/api/*`.

**Database.** PostgreSQL is preferred for deployment. The app accepts a bare `postgresql://` URL and normalizes it to the installed psycopg 3 driver. Run migrations with `alembic upgrade head`.

**Synthetic seeding in deployment.** `SEED_ON_STARTUP=true` seeds only when the database is empty. Disable it if you want to start clean; demo reset remains separately gated.

---

## 13. Configuration reference

Backend environment variables (see `backend/.env.example`): `DATABASE_URL`, `JWT_SECRET`, `JWT_ALGORITHM`, `JWT_EXPIRE_MINUTES`, `COOKIE_NAME`, `COOKIE_SECURE`, `COOKIE_SAMESITE`, `COOKIE_DOMAIN`, `FRONTEND_ORIGIN`, `ALLOWED_ORIGINS`, login rate limits, `LLM_PROVIDER`/`LLM_*`, agent timeout/retries, `MODEL_ARTIFACT_PATH`, `SEED_ON_STARTUP`, `SEED_BACKGROUND`, `DEMO_RESET_ENABLED`, `SEED`.

Frontend environment variables: `BACKEND_URL`, `SESSION_COOKIE_NAME`.

Never commit real `.env` files, API keys, database passwords, JWT secrets or local databases. The provided `.gitignore` excludes them and all generated artifacts.

---

## 14. Limitations and non-claims

- **Synthetic only.** No real banking integration, no real transfer execution, no production customer data.
- **Not compliant.** No claim of PCI DSS, RBI, SOC 2, ISO 27001, GDPR or any other standard; no audit has been performed.
- **PDF reports are not implemented.** CSV export is available; PDF is explicitly out of scope for this build. The UI states this.
- **ML metrics are illustrative.** The Isolation Forest is trained on a small synthetic dataset; scores are a supporting signal, not validated production model performance.
- **LLM is optional and unconfigured by default.** No external model is called unless configured; outputs are evidence-only.
- **Rate limiting is in-process.** It is suitable for demo scale only; distributed deployments need shared state.
- **Verification delivery is in-app only.** No email/SMS channel; customers see requests in Security Alerts.
- **SQLite is the local default.** Production should use PostgreSQL and run migrations.
- **Alerting/metrics are basic.** `/api/metrics` and structured logs exist, but there is no full observability stack or on-call integration.
- **Responsive UI is implemented but not screenshot-verified** in this automation environment; the in-app browser exposed no viewport.
- **Browser automation did not submit** a new-beneficiary transfer or a dispute report because the safety classifier blocked those irreversible-looking actions; endpoint correctness for reporting is covered by tests, and the transfer pipeline was exercised live for a saved beneficiary.
