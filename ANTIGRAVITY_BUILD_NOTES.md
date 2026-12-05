# Antigravity Build Notes — Tracker

## Initial Workspace Inspection (2026-11-28)
- Repository started greenfield with:
  - `ExpenseTracker_AntiGravity_Project_Spec_v3_PostgreSQL_17.md`
  - `openspec/config.yaml` (`schema: spec-driven`)
  - `.agents/skills/openspec*`
- Toolchain detected:
  - Node.js `v22.12.0`, npm `10.9.0`
  - Local PostgreSQL installations under `C:\Program Files\PostgreSQL\`: `16`, `17`, and `18` (`psql` on `PATH` points to `18.1`; PostgreSQL `17.5` resides at `C:\Program Files\PostgreSQL\17\bin` on port `5432`).
  - Docker `28.3.3` available as optional containerized PostgreSQL 17 alternative.

## Architecture & Scope Baseline
- **Monorepo**: npm workspaces (`apps/web`, `apps/api`, `packages/shared`) plus root `prisma/`, `e2e/`, and `docs/`.
- **Authoritative Store**: PostgreSQL 17 via Prisma ORM (`BIGINT` minor units in paise for INR, `DATE` calendar dates in `Asia/Kolkata` default timezone).
- **Auth & Security**: Single-user setup lock (`POST /api/auth/setup` disabled permanently after owner creation), Argon2id password hashing, SHA-256 hashed server-side session tokens in `HttpOnly` cookies, CSRF double-submit header + origin check, rate limiting, and user-scoped repositories.
- **v1 Decisions**:
  - Target local PostgreSQL 17 explicitly (`expense_app` role owning `expense_tracker` and `expense_tracker_test`; `docker-compose.yml` kept optional).
  - Include `tags` (`TEXT[]`) on expenses in v1 for Transaction search parity; receipt uploads deferred to P1.
  - Keep production database initially empty of fake transactions; `prisma/seed.ts` seeds only default categories and settings.
  - Recurring templates never auto-create transactions; expenses are created only after explicit user confirmation and save.
  - Soft-delete (`deleted_at`) with short-lived Undo restore; excluded from all totals, analytics, budgets, and exports.
  - No WhatsApp, SMS, email, calendar, push, or reminder integrations in v1.

## Verification Log (2026-12-05)
- **PostgreSQL 17.5 Migrations & Seed**: Applied `20261128000000_init` via `prisma migrate deploy` on clean `expense_tracker` and `expense_tracker_test` databases; verified idempotent `npm run db:seed`.
- **Lint & Typecheck**: `npm run lint` (ESLint across `@tracker/shared`, `@tracker/api`, `@tracker/web`) and `npm run typecheck` (`tsc --noEmit` across all workspaces) passed with 0 errors.
- **Production Build**: `npm run build` compiled `@tracker/shared`, `@tracker/api`, and `@tracker/web` (with `vite-plugin-pwa` manifest and service worker precache).
- **Unit, Component & Integration Tests (`npm test`)**:
  - `@tracker/shared`: 6/6 tests passed (`utilities.test.ts`).
  - `@tracker/api`: 15/15 PostgreSQL 17 integration tests passed across 5 suites (`auth`, `expenses-categories`, `analytics`, `excel-backups`, `budgets-recurring-settings`).
  - `@tracker/web`: 4/4 Vitest component/service tests passed (`smoke.test.tsx`, `app-components.test.tsx`).
- **End-to-End Tests (`npm run test:e2e`)**: Playwright Chromium happy-path + failure-mode + keyboard + 375px mobile overflow audit passed against PostgreSQL 17 (`expense_tracker_test`).
- **Scope Audit**: Verified zero WhatsApp/SMS/email/reminder dependencies or modules exist in source trees.
