# Proposal: Tracker — Personal Expense Management Web Application (v1)

## Why

Provide a single-user, cross-device personal expense tracking web application and installable PWA backed by **PostgreSQL 17** as the authoritative source of truth. The application makes recording daily expenses fast and reliable on mobile and desktop while offering rich analytics, monthly/category budgets, recurring-expense templates, validated JSON backup/restore, and one-click generation of a canonical `ExpenseTracker.xlsx` workbook from committed database records.

## What Changes

- Initialize a TypeScript monorepo (`apps/web`, `apps/api`, `packages/shared`, `prisma/`, `e2e/`) with React + Vite + Express + Prisma + PostgreSQL 17.
- Implement single-owner authentication (`SetupPage`, `LoginPage`), hashed opaque server-side sessions (`HttpOnly` cookies), CSRF protection, and rate limiting with public registration disabled.
- Implement full expense lifecycle (create, read, update, duplicate-to-today, soft-delete with `deleted_at`, and Undo restore), including optional `tags`, `quantity`, `unit_price_minor`, `merchant`, and `notes`, stored with `BIGINT` minor units (paise for INR).
- Implement user-scoped categories (14 seeded defaults, create/rename/archive) and allowlisted payment methods.
- Build responsive Dashboard (`/`) and Analytics (`/analytics`) views powered by a single shared timezone-aware reporting service (`Asia/Kolkata` default).
- Implement overall monthly and category budgets (`/budgets`) with configurable in-app threshold indicators (75%, 90%, 100%) and non-color accessibility cues.
- Implement recurring expense templates (`/recurring`) that prefill the expense form and create real expenses only upon explicit user save.
- Implement deterministic ExcelJS generation of `ExpenseTracker.xlsx` (6 worksheets), download fallback, optional File System Access API local write, JSON snapshot backup, and transactional preview-before-commit import/restore (`/reports`).
- Implement account & display settings (`/settings`), safe `Clear all data`, Vite PWA app-shell caching, and IndexedDB unsaved draft preservation (`Draft — not saved to PostgreSQL`).

### Explicitly Out of Scope (v1)

- WhatsApp, SMS, email, calendar, push, or any reminder/notification scheduler or logs.
- Bank scraping, UPI payment APIs, SMS reading, paid AI/external APIs, multi-user collaboration, public registration, and automatic third-party cloud backups.
- Receipt file attachments (deferred to P1).
- Automatic/silent transaction generation from recurring templates or fake sample transactions in initial database seeding.

### Resolved Planning Decisions

1. **PostgreSQL 17 Target**: Connect explicitly to the existing local PostgreSQL 17 installation (`C:\Program Files\PostgreSQL\17`) rather than relying on `PATH` `psql` (which points to v18.1); retain `docker-compose.yml` (`postgres:17-alpine`) as an optional alternative.
2. **Database Seeding**: Keep production database initially empty of transactions; `prisma/seed.ts` seeds only default categories, settings, and CLI-driven owner setup when configured.
3. **Expense Tags**: Include `tags` (`TEXT[]`) in v1 so Transaction search by item, merchant, note, or tag works consistently end to end.
4. **Recurring Expenses**: Only create an expense when the user explicitly confirms and saves the prefilled form.
5. **Expense Deletion**: Use soft deletion (`deleted_at TIMESTAMPTZ`) with a short-lived Undo restore action; exclude soft-deleted rows from all totals, analytics, budgets, and exports.

## Capabilities

### New Capabilities

- `auth-sessions`: One-time owner setup, login/logout, password change, rate-limited authentication, hashed server-side sessions, and CSRF protection.
- `expenses-core`: Authoritative PostgreSQL expense CRUD, soft-delete/restore, duplicate, tags, minor-unit money handling, and server-side search/filter/sort/pagination with filtered totals.
- `categories-payments`: Per-user category management (14 defaults, create/rename/archive) and allowlisted payment methods.
- `analytics-dashboard`: Shared timezone-consistent KPIs, daily/monthly spending trends, category/payment breakdowns, MoM comparisons, and top merchants.
- `budgets`: Monthly overall and category-level budget limits, elapsed spending tracking, and accessible in-app threshold statuses.
- `recurring-templates`: Weekly/monthly/yearly templates, due-date views, and explicit prefilled expense creation.
- `excel-backups`: Six-sheet `ExpenseTracker.xlsx` ExcelJS export, optional browser File System Access API local save, JSON backup snapshot, and validated transactional import/restore.
- `settings-pwa`: Persistent `UserSettings`, theme switching, re-authenticated `Clear all data`, PWA app-shell caching, and offline unsaved draft preservation.

### Modified Capabilities

- None (greenfield repository).

## Impact

- **Repository**: Creates `apps/web`, `apps/api`, `packages/shared`, `prisma/`, `e2e/`, `docs/`, `.env.example`, `.gitignore`, `docker-compose.yml`, `package.json`, `tsconfig.base.json`, `README.md`, and `ANTIGRAVITY_BUILD_NOTES.md`.
- **Database**: Requires a dedicated PostgreSQL 17 database (`expense_tracker`) and least-privilege role (`expense_app`) initialized via Prisma Migrate.
- **Verification**: Requires Vitest (unit/component), Supertest + PostgreSQL 17 (integration), ExcelJS export verification, clean-DB migration checks, and Playwright E2E tests.
