# PaisaLog — Personal Finance Tracker

Production-grade finance app: **Expo (React Native) for Android + iOS** · **NestJS + Prisma + PostgreSQL** backend.
Web is out of scope by decision. Money is stored as integer paise — never floats.

See `docs/ARCHITECTURE.md` for full design decisions and `ui/index.html` for the interactive UI prototype (black/monochrome theme).

## Repo layout
```
backend/   NestJS API — auth (JWT + refresh rotation), workspaces, RBAC,
           accounts, categories, transactions (atomic transfer legs, reversals)
mobile/    Expo app — expo-router shell, black design tokens, dashboard,
           activity, reports, expense/income/transfer forms
ui/        Static UI prototype (design reference)
docs/      Architecture decisions
```

## Quickstart

> New machine? Full step-by-step (secrets, tunnels, data migration, builds): [SETUP.md](SETUP.md).

### 1. Database
```bash
docker compose up -d db redis
```

### 2. Backend
```bash
cd backend
cp .env.example .env          # then set real JWT secrets
npm install
npm run prisma:migrate        # creates schema (add a migration named init)
npm run seed                  # demo@paisalog.app / Demo@1234
npm run start:dev             # API on :3000, Swagger at /docs
```

### 3. Mobile app
```bash
cd mobile
cp .env.example .env          # EXPO_PUBLIC_API_URL -> your machine's LAN IP on :3000
npm install
npx expo start                # scan QR with Expo Go (Android/iOS)
```

## Financial integrity (what the code enforces)
- `POST /v1/workspaces/:id/transfers` writes ONE transaction with DEBIT+CREDIT legs and
  updates both account balances in a single `prisma.$transaction` — never partially applied.
- Transfers/reversals are excluded from income/expense aggregates by `kind`.
- “Delete” = `POST /transactions/:id/reverse` posts an offsetting REVERSAL; the original row
  and its audit trail are kept forever.
- Splits must sum exactly to the parent amount (validated before insert).
- Every mutation carries an idempotency key (offline replays can't duplicate entries).
- Amounts cross the API as decimal **strings**, become `BigInt` paise at the edge.

## Phase status (blueprint roadmap)
- **Phase 1 ✅**: auth + refresh rotation, workspace provisioning on signup, RBAC guard,
  accounts CRUD/archive, categories, expense/income/transfer/reversal, dashboard summary API,
  Expo app with all five tabs and working forms. (smoke-test.ps1: 12/12)
- **Phase 2 ✅**: member invitations (token flow) + accept UX, role & granular-permission
  editing (server-enforced), account-creation modal, recent activity on dashboard,
  Jest unit + integration suites (`npm run test:all`), GitHub Actions CI (`.github/workflows/ci.yml`).
  (smoke-members.ps1: 7/7)
- **Phase 3 ✅**: budgets with configurable thresholds + deduped notifications to all members,
  recurring transactions (double-run protected via unique run rows + idempotency keys), savings
  goals, notifications inbox + Budgets & goals screens.
  (smoke-phase3.ps1: 12/12 · regression: smoke-test 12/12, smoke-members 7/7 · Jest 15/15)
- **Phase 4 ✅**: report series (monthly income/expense/net, raw SQL date_trunc), by-category shares,
  CSV export (Excel-ready UTF-8 BOM, RBAC-gated `reports:export`), category drill-down,
  pure-RN bar chart (no native deps), range picker (month/3/6/12) on Reports.
  (smoke-phase4.ps1: 16/16)
- **Phase 5 ✅**: deterministic local NL parser ("spent 250 on groceries yesterday" → exact-paise
  proposal, confirmation-gated, read-only), receipt intake endpoint (OCR adapter slot, 501 until
  OCR_PROVIDER set), credit-card accounts (limit/billDay/dueDay, owed/utilisation/cycle/min-due
  math), Quick Add screen. (smoke-phase5.ps1: 18/18 · Jest 21/21)
- **Phase 6 ✅**: offline write queue (AsyncStorage FIFO replay, idempotency-key safe — replays can't
  double-post), security hardening (throttler: 300 req/min global, 10/min on login/register, plus a
  daily refresh-token purge), Swagger UI served 100% same-origin (no CDN, works offline), deployment
  configs: multi-stage backend `Dockerfile` + compose `api` service (`docker compose --profile app up`),
  `eas.json` build channels. (smoke-phase6.ps1: 9/9)

**Suite totals**: 74 E2E checks across 6 smoke scripts + 21 Jest tests, all green on the final build.

## Deploying

```bash
# API + Postgres + Redis as containers (migrations run at boot)
JWT_ACCESS_SECRET=… JWT_REFRESH_SECRET=… docker compose --profile app up --build

# Mobile builds (after `eas login`): preview → production channels
eas build --profile preview --platform all
```

## Load testing

Zero-dependency closed-workload harness (`backend/scripts/loadtest.js`): N virtual users mix
reads + writes for a duration, then it re-reads every balance and asserts **zero ledger drift**
(every posted expense reflected exactly once — idempotency keys make retries safe).

```powershell
# in one shell — auth routes throttle to 10/min by design, so the harness raises the
# *global* limit for the test window only (THROTTLE_LIMIT is never raised in prod):
$env:THROTTLE_LIMIT='100000'; node dist/main.js

# in another:
node scripts/loadtest.js --users 20 --seconds 30
```

Last run (dev machine, Postgres in Docker): 1,427 requests at 46 req/s, p50 391ms / p95 895ms,
0 errors, **no ledger drift**.

## E2E suites

`smoke-test.ps1`, `smoke-members.ps1`, `smoke-phase3..6.ps1` — self-seeding (fresh users per run),
run from `backend/` with `powershell -ExecutionPolicy Bypass -File .\smoke-<name>.ps1` against a
live API. CI runs all of them plus Jest on every push. Because auth is deliberately rate-limited,
space consecutive suite runs ~1 minute apart if you run them by hand.

