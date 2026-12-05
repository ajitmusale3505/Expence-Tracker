# Design: Tracker — Personal Expense Management Web Application

## Context

The workspace is currently greenfield (`ExpenseTracker_AntiGravity_Project_Spec_v3_PostgreSQL_17.md` plus `openspec/` configuration). The local Windows host has Node.js `v22.12.0`, npm `10.9.0`, and PostgreSQL `16`, `17`, and `18` installed (`psql` on `PATH` resolves to `18.1`, while PostgreSQL `17` resides under `C:\Program Files\PostgreSQL\17\bin`). Docker `28.3.3` is also present.

## Goals / Non-Goals

### Goals
- Enforce PostgreSQL 17 as the single authoritative source of truth for all committed expense, category, budget, recurring template, setting, and session data.
- Guarantee exact integer minor-unit arithmetic (`BIGINT` paise) on the backend and consistent `YYYY-MM-DD` / configured-timezone (`Asia/Kolkata` default) calendar boundaries across Dashboard, Analytics, Budgets, and `ExpenseTracker.xlsx`.
- Protect all personal financial APIs with single-owner authentication, hashed `HttpOnly` cookie sessions, CSRF checks, and per-user ownership scoping on every query.
- Ensure ExcelJS exports, JSON backups, and transactional imports never silently lose, fabricate, or partially mutate data.
- Deliver a responsive, accessible PWA shell that preserves unsaved drafts locally when offline without ever falsely reporting an offline draft as saved to PostgreSQL.

### Non-Goals
- No WhatsApp, SMS, email, calendar, push, or reminder features or dependencies.
- No paid AI/external APIs, bank/UPI integrations, or multi-user public registration.
- No receipt file uploads in v1 (deferred to P1).
- No offline mutation queue for silent background create/edit/delete sync in v1.

## Architecture Decisions

### 1. Monorepo & Runtime Separation
- **Decision**: Organize into npm workspaces: `apps/web` (React + Vite + TS), `apps/api` (Express + TS), `packages/shared` (Zod schemas, DTOs, enums, pure money/date utilities), and root `prisma/` (`schema.prisma`, `migrations/`, `seed.ts`).
- **Rationale**: Keeps browser code strictly isolated from database drivers/secrets while sharing exact Zod validation rules and DTO contracts.

### 2. PostgreSQL 17 Targeting & Connection Hygiene
- **Decision**: Target the local PostgreSQL 17 instance explicitly (using `C:\Program Files\PostgreSQL\17\bin\psql.exe` / dedicated port in `DATABASE_URL`) with least-privilege role `expense_app` on database `expense_tracker`. Provide `docker-compose.yml` pinned to `postgres:17-alpine` as an optional alternative.
- **Rationale**: Prevents accidental connections to PostgreSQL 18.1 via `PATH` and avoids running the app as `postgres` superuser.

### 3. Exact Monetary Storage (`BIGINT` Minor Units)
- **Decision**: Store all amounts (`amount_minor`, `unit_price_minor`, `limit_minor`, `suggested_amount_minor`) as PostgreSQL `BIGINT` with `CHECK (> 0)`. Parse decimal inputs via string-to-minor-unit conversion (`parseMajorToMinor`), aggregate using `BigInt` / SQL `SUM`, and validate `Number.isSafeInteger` before serializing JSON DTOs.
- **Rationale**: Eliminates IEEE-754 floating-point drift and `JSON.stringify(BigInt)` crashes.

### 4. Timezone-Consistent Calendar Dates
- **Decision**: Store `expense_date` and `next_due_date` as PostgreSQL `DATE` (`YYYY-MM-DD`), never `TIMESTAMPTZ`. Resolve "today", "7 days", "this month", "last month", and elapsed calendar days using `UserSettings.timezone` (`Asia/Kolkata` default) in a single shared reporting module.
- **Rationale**: Prevents UTC midnight shifts around `00:00`–`05:30 IST` from placing transactions on the wrong day or month.

### 5. Same-Origin Cookie Sessions + CSRF + Rate Limiting
- **Decision**:
  - One-time setup (`POST /api/auth/setup`) allowed only when `users` count is `0`; disabled permanently afterward (`409`).
  - Passwords hashed with Argon2id.
  - Sessions stored in PostgreSQL `sessions` table containing only `SHA-256(token)` and per-session `csrf_secret`; browser receives `HttpOnly`, `SameSite=Lax`, `Secure` (in production) session cookie.
  - Development proxies `/api/*` through Vite (`:5173` -> `:4000`) for same-origin cookie behavior; state-changing authenticated endpoints enforce `Origin`/`Referer` checks plus `X-CSRF-Token`.
  - Apply `express-rate-limit` on login, setup, password change, replace-import, and clear-data endpoints.
- **Rationale**: Keeps credentials out of `localStorage` and defends against brute-force and CSRF attacks.

### 6. Soft Deletion, Partial Uniqueness & Tags
- **Decision**:
  - `expenses.deleted_at TIMESTAMPTZ NULL` enables soft delete with short-lived Undo (`POST /api/expenses/:id/restore`); all queries, totals, budgets, and exports filter `deleted_at IS NULL`.
  - Add SQL partial unique indexes in the Prisma migration for `budgets`: `UNIQUE (user_id, month, category_id) WHERE category_id IS NOT NULL` and `UNIQUE (user_id, month) WHERE category_id IS NULL`.
  - Include `expenses.tags TEXT[] NOT NULL DEFAULT '{}'` in v1.
  - Store `budget_warning_pct` (default `75`) and `budget_critical_pct` (default `90`) on `user_settings` with `CHECK` constraints.
- **Rationale**: Avoids PostgreSQL `NULL != NULL` duplicate overall-budget rows, keeps Undo reliable, and satisfies v1 tag search without schema churn.

### 7. Deterministic `ExpenseTracker.xlsx` & File System Access Fallback
- **Decision**: Generate `ExpenseTracker.xlsx` (6 sheets: `Transactions`, `Monthly Summary`, `Category Summary`, `Payment Methods`, `Budgets`, `App Metadata`) in memory on the backend using ExcelJS from a consistent snapshot transaction. On the frontend, feature-detect `showOpenFilePicker`/`showSaveFilePicker` and store the browser `FileSystemFileHandle` only in local IndexedDB (`local-file-handle.service.ts`), falling back cleanly to standard download when unsupported or permission is denied.
- **Rationale**: Server remains stateless with respect to client paths; local write errors never jeopardize PostgreSQL records.

### 8. PWA Shell & Unsaved Drafts
- **Decision**: Use `vite-plugin-pwa` for app-shell/static asset caching only. Store unsaved form drafts in Dexie/IndexedDB clearly labeled `Draft — not saved to PostgreSQL`. Display online/offline and `/api/health` status independently.
- **Rationale**: Guarantees users never mistake an offline draft for a committed database record.

## Data Model Summary

Tables in `prisma/schema.prisma`:
- `User` (`users`), `Session` (`sessions`), `UserSettings` (`user_settings`)
- `Category` (`categories`) with `(user_id, normalized_name)` unique index
- `Expense` (`expenses`) with `(user_id, expense_date DESC)`, `(user_id, category_id, expense_date)`, `(user_id, payment_method, expense_date)` partial indexes (`WHERE deleted_at IS NULL`)
- `Budget` (`budgets`) with partial unique indexes for category vs overall monthly budgets
- `RecurringExpenseTemplate` (`recurring_expense_templates`)
- `AuditEvent` (`audit_events`) for auth, export, import commit, and clear-data events (secret/note-free metadata)

## Risks / Trade-offs

- **Local PG Port Conflict**: Having PG 16, 17, and 18 on the same Windows machine can cause port/binary confusion. Mitigation: explicitly inspect/configure PG 17 port and document PowerShell verification commands in `README.md`.
- **Browser API Variance**: File System Access API works primarily in Chromium desktop contexts over HTTPS/`localhost`. Mitigation: mandatory download fallback (`Download-only mode`) and clear permission-reconnect UX.
- **OpenSpec CLI Absent Locally**: `@fission-ai/openspec` is not installed globally on this host. Mitigation: install or invoke `@fission-ai/openspec` prior to running automated OpenSpec validation/archive commands.

## Migration & Setup Plan

1. Verify local PostgreSQL 17 service and port; create `expense_app` role and `expense_tracker` database.
2. Author `prisma/schema.prisma` and initial SQL migration (including `CHECK` constraints and partial unique indexes); validate with `prisma migrate deploy` on a clean database.
3. Implement idempotent `prisma/seed.ts` (default categories + settings; optional CLI owner setup via env without hardcoded secrets).
4. Implement Milestones 1–6 sequentially, passing each milestone gate before advancing.
