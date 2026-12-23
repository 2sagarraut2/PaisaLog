# Personal Finance Tracker — Architecture & Tech Decisions

## 0. Locked product decisions
- **Client: React Native + Expo for Android + iOS.** One shared TypeScript codebase for both
  mobile platforms.
- **Web is out of scope** (secondary, not being built). No react-native-web compatibility layer,
  no web-specific code paths.
- **Money correctness lives on the server.** The client never computes balances as source of
  truth; it displays server-projected balances and drafts writes locally for offline sync.
- **Offline sync = mutation queue, not a mirrored DB.** Writes that die without a response
  (device offline) are persisted to an AsyncStorage FIFO and replayed in order on reconnect.
  Every mutation already carries an idempotency key that the server dedupes on, so replays can
  never double-post; permanently-invalid (4xx) queued items are dropped, 5xx/offline stops the
  replay head. WatermelonDB stays a future option if read-heavy offline browsing is ever needed.
- **Swagger is served same-origin from the bundled swagger-ui-dist** — no CDN — so /docs works
  on locked-down or offline networks.

## 1. Data Storage

### Primary database: PostgreSQL 16
- **Single source of truth** for all financial records.
- Money is stored as **`BIGINT` integer minor units (paise)** plus a `currency CHAR(3)`.
  Never floats, never doubles. Percentages via `NUMERIC` aggregates or integer math in services.
- **UUIDv7 primary keys** (time-ordered, index-friendly).
- **Workspace isolation on every table**: all financial rows carry `workspace_id`; enforced by
  foreign keys + repository-layer scoping + Postgres Row-Level Security as defense in depth.
- **Soft deletes** (`deleted_at`) on financial records; a hard delete is never exposed to users.
- **Audit trail**: `audit_logs` records actor, entity, before/after JSON diff, IP, timestamp (UTC).
- Timestamps are stored **UTC (`timestamptz`)**; the client renders in the device timezone.

### Core tables
```
users, workspaces, workspace_members, roles, role_permissions, invitations, sessions
accounts, transactions, transaction_legs, transaction_splits, transfers
categories, budgets, budget_periods, recurring_rules, recurring_runs
notifications, user_devices, attachments, audit_logs
financial_goals, credit_cards, loans, loan_emis, report_exports
```

### Financial integrity rules (enforced in DB + service layer)
1. **Transfers** are one logical record with **two `transaction_legs`** (debit + credit). A partial
   write is impossible: both legs + both balance updates happen in a single DB transaction.
2. Transfers and credit-card repayments are excluded from income/expense aggregates by
   `transaction.kind` (`EXPENSE | INCOME | TRANSFER | TRANSFER_REVERSAL | CARD_PAYMENT`).
3. `transaction_splits` rows must sum exactly to the parent amount — checked with a
   `DEFERRABLE` constraint trigger inside the same transaction.
4. Editing a posted transaction writes an immutable `audit_logs` diff and recomputes derived
   balances from legs (balances are a projection, never independently edited).
5. Deletion = **reversal transaction** referencing the original; original row is retained.
6. Every financial write is inside `prisma.$transaction` with serializable isolation for
   balance-touching operations; idempotency keys guard recurring/offline replays.

### Supporting stores
| Store | Purpose |
|---|---|
| **Redis** | Dashboard aggregate cache (short TTL, event-invalidated), rate limiting, BullMQ queue backend |
| **BullMQ** | Recurring transaction posting, budget threshold evaluation, report generation, notification fan-out |
| **S3-compatible object storage** | Receipts (presigned direct upload), generated PDFs/XLSX with expiring download URLs |
| **Expo SQLite (WatermelonDB) on device** | Offline write queue: local UUID + idempotency key; server dedupes on sync; conflicts surface to the user, never auto-overwrite |
| **FCM (via Expo Notifications)** | Push tokens per device; deep links to entities |

## 2. Tech Stack

### Mobile: React Native via **Expo** (Android + iOS, single codebase)
- **Expo SDK + expo-router** — one TypeScript codebase, OTA updates via EAS Update.
- **State/data:** TanStack Query (server cache) + Zustand (local UI state).
- **API:** Axios client with auth interceptor (access/refresh rotation, retry).
- **Local DB:** **WatermelonDB over SQLite (expo-sqlite)** — sync-friendly offline store with a
  dedicated `pending_writes` table carrying idempotency keys.
- **Charts:** `react-native-svg` + Victory Native (donut, bars, trend lines, drill-down taps).
- **Forms/validation:** react-hook-form + zod (zod schemas shared with backend DTOs).
- **Auth:** keychain-backed token storage (expo-secure-store), biometric gate via expo-local-authentication.
- **Voice entry:** Android SpeechRecognizer / iOS Speech framework through one `SpeechService`
  module (the only native module boundary).
- **Design tokens (Colors, spacing, type scale, `MoneyText` with tabular figures) are a single
  TS module**, so themes — light/dark and any re-skin — are one-file swaps. The UI prototype in
  `ui/index.html` mirrors these exact tokens.
- Native look on both platforms comes free from RN primitives (SafeArea, platform-adaptive
  controls); charts and cards are custom-styled, not stock widgets.

### Backend
Node.js 22, NestJS, TypeScript strict, Prisma, class-validator DTOs, Swagger at `/docs`,
API versioning (`/v1`), BullMQ workers in a separate container. Shared zod/DTO types published
as an internal package consumed by the Expo app.

### Infra
EAS Build (store submissions), Docker Compose for backend dev; managed Postgres + Redis in
staging/prod; S3; GitHub Actions CI (lint → unit → integration against Postgres service
container → EAS build); Sentry client + server; automated daily DB backups with PITR.

### AI entry
On-device speech-to-text → LLM with strict JSON-schema tool output → **backend validation**:
amount parses to minor units, category/account fuzzy-matched against *the user's own* records,
confidence below threshold forces the confirmation screen. AI never writes to the database; it
only drafts a DTO the standard validated transaction endpoint accepts. Receipt OCR runs
server-side (vision model / Azure Document AI) with per-field confidence returned for review.

## 3. Phasing (matches the blueprint roadmap)
1. Auth, workspaces, RBAC, DB schema, migrations
2. Accounts, transactions (expense/income/transfer), categories, dashboard
3. Budgets + thresholds, notifications, recurring, goals
4. Reports, charts, XLSX/PDF exports
5. Voice/AI entry, receipt OCR, credit cards/debt
6. Offline sync, security hardening, load tests, deployment
