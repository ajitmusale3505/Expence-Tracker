# Tasks: Tracker v1 Implementation Plan

## Milestone 1 — Full-Stack Foundation, Prisma Schema & Auth

- [x] 1.1 Document initial workspace inspection and architecture baseline in `ANTIGRAVITY_BUILD_NOTES.md`.
- [x] 1.2 Initialize root npm workspaces (`package.json`, `tsconfig.base.json`, `.gitignore`, `.env.example`, optional `docker-compose.yml` pinned to `postgres:17-alpine`).
- [x] 1.3 Scaffold `packages/shared` with strict TypeScript, payment-method/source/interval enums, DTO types, Zod schemas, and pure money/date utilities.
- [x] 1.4 Scaffold `prisma/schema.prisma` (`User`, `Session`, `UserSettings`, `Category`, `Expense`, `Budget`, `RecurringExpenseTemplate`, `AuditEvent`) and generate initial migration with SQL `CHECK` constraints and partial unique indexes for `budgets`.
- [x] 1.5 Implement idempotent `prisma/seed.ts` (14 default categories and initial `UserSettings`, optional CLI owner setup when env vars are set, zero fake transactions).
- [x] 1.6 Implement `apps/api` core: Zod env config, secret-redacting logger, request ID middleware, Helmet, strict CORS, rate limiter, CSRF middleware, Argon2id password helper, session cookie auth (`setup-status`, `setup`, `login`, `logout`, `me`, `change-password`), error handler envelope, and `GET /api/health`.
- [x] 1.7 Implement `apps/web` core: Vite proxy (`/api` -> `:4000`), CSS tokens/light-dark themes (`tokens.css`, `themes.css`), React Router + `ProtectedRoute`, `AppShell` (`Sidebar`, `TopBar`, `MobileNavigation`), `SetupPage`, `LoginPage`, and empty `DashboardPage`.
- [x] 1.8 Verify Milestone 1 gate: clean PostgreSQL 17 migration from scratch, unit tests for money/date helpers, integration tests for setup lock/login/401/CSRF, `typecheck`, `lint`.

## Milestone 2 — Core Expense Lifecycle, Categories & Transaction History

- [x] 2.1 Implement `category.repository` and `category.service` (list, create with normalized uniqueness, rename, archive/unarchive, prevent hard-delete when referenced) + `/api/categories` routes.
- [x] 2.2 Implement `expense.repository` and `expense.service` (create, get, update retaining `id`/`createdAt`, soft-delete `deletedAt`, restore, duplicate-to-today, server-side search across item/merchant/note/tags, filters, sorting with deterministic tie-breaker, pagination, and server-calculated `filteredTotalMinor` + `filteredCount`) + `/api/expenses` routes.
- [x] 2.3 Build reusable form and list components (`AmountInput`, `DateInput`, `CategorySelect`, `PaymentMethodSelect`, `MoneyText`, `ExpenseForm` with quantity/unit-price confirmation prompt and double-submit guard, `ExpenseRow`, `ExpenseCard`, `ExpenseFilters`).
- [x] 2.4 Implement `AddExpensePage` (`/expenses/new` + quick-add modal) with quick presets, `Duplicate last expense`, `Save & add another`, `Save & return`, dirty-form confirmation, and confirmed PostgreSQL save messaging.
- [x] 2.5 Implement `TransactionsPage` (`/transactions`) with active filter chips, reset, desktop table / mobile card responsive switch, edit modal, duplicate action, and soft-delete confirmation with Undo toast.
- [x] 2.6 Add Category management UI (create/rename/archive) accessible from Settings/Transactions.
- [x] 2.7 Verify Milestone 2 gate: unit/integration tests for amount validation, category ownership, cross-user UUID isolation, filtered totals across pages, and UI persistence across reloads.

## Milestone 3 — Dashboard & Analytics

- [x] 3.1 Build shared timezone-aware `analytics.service` calculating Today, 7 days, This month, Last month, Custom ranges, elapsed-calendar-day average, category shares, payment-method distribution, 6/12-month trends, highest-spending day, top merchants, and zero-baseline-safe MoM comparisons.
- [x] 3.2 Expose `GET /api/analytics/summary` and `GET /api/analytics/trends`.
- [x] 3.3 Build `DashboardPage` (`/`) with period selector, 4 `MetricCard`s, Recharts `SpendingTrendChart`, `CategoryBreakdownChart`, payment-method breakdown, recent transactions with quick edit, DB/Excel status badges, and clean empty state.
- [x] 3.4 Build `AnalyticsPage` (`/analytics`) with range selector, daily & 6/12-month trend charts, category share table + accessible chart legend, payment distribution, MoM comparison cards, top merchants, and insufficient-history empty states.
- [x] 3.5 Verify Milestone 3 gate: unit/integration tests for `Asia/Kolkata` month/year boundaries, zero-spend `NaN`/`Infinity` prevention, and exact minor-unit reconciliation against fixture PostgreSQL data.

## Milestone 4 — Excel Workbook (`ExpenseTracker.xlsx`) & Backup/Restore

- [x] 4.1 Implement `export-xlsx.service` using ExcelJS inside a consistent DB snapshot transaction to produce all 6 sheets (`Transactions`, `Monthly Summary`, `Category Summary`, `Payment Methods`, `Budgets`, `App Metadata`) with exact columns, freeze/autofilter, Excel dates, numeric currency formats, and `AuditEvent` logging.
- [x] 4.2 Implement `backup-json.service` (`GET /api/exports/backup.json`) exporting versioned snapshot without auth secrets.
- [x] 4.3 Implement `import.service` (`POST /api/imports/preview` and `POST /api/imports/commit`) supporting `.json` backups and `.xlsx` `Transactions` sheets, dry-run validation (`new`, `duplicate`, `conflicting`, `invalid`), user ownership remapping, password re-auth for `replace`, and single-transaction commit/rollback.
- [x] 4.4 Implement frontend `local-file-handle.service.ts` (File System Access API feature detection, IndexedDB handle storage, serialized write lock, `NotAllowedError`/`AbortError` handling, `Download-only mode` fallback).
- [x] 4.5 Build `ReportsPage` (`/reports`) with DB health panel, workbook summary, `Download latest Excel`, `Save/update local master workbook`, `Reconnect local Excel file`, `Download JSON backup`, and validated `Import / Restore` preview & commit wizard.
- [x] 4.6 Verify Milestone 4 gate: ExcelJS buffer structure & Dashboard totals parity tests, JSON round-trip restore test, duplicate/conflict preview tests, forced-error rollback test, and denied local-file fallback verification.

## Milestone 5 — Budgets, Recurring Templates, Settings & Complete Workflows

- [x] 5.1 Implement `budget.repository`, `budget.service`, and `/api/budgets` (`GET`, `PUT`, `DELETE`) computing actual spend, remaining, percentage used, and warning/critical/exceeded statuses using configured thresholds.
- [x] 5.2 Build `BudgetsPage` (`/budgets`) with month selector, overall monthly budget card, category budget list, progress bars with non-color icon/text status badges, and CRUD modal.
- [x] 5.3 Implement `recurring.repository`, `recurring.service`, and `/api/recurring` (`GET`, `POST`, `PATCH`, `DELETE`) with computed due status (`overdue`, `due_today`, `upcoming`) and zero background auto-creation.
- [x] 5.4 Build `RecurringPage` (`/recurring`) with template management and `Add as expense` flow opening a prefilled `ExpenseForm` (plus optional checked-by-default `"Advance next due date"` after explicit save).
- [x] 5.5 Implement `settings.repository`, `settings.service`, and `/api/settings` (`GET`, `PATCH`, `POST /api/settings/clear-data`) + `SettingsPage` (`/settings`) for currency, timezone, week start, date format, theme, defaults, thresholds, password change, logout, local Excel status, and `Clear all data` (re-auth + backup reminder + typed `DELETE`).
- [x] 5.6 Audit all navigation links, dialogs, session-expiry redirects, loading/empty/error states, and verify zero reminder/messaging/notification code or unused dependencies exist.
- [x] 5.7 Verify Milestone 5 gate: integration tests for budget uniqueness/thresholds, recurring non-auto-creation, settings persistence, and `Clear all data` transactional scoping.

## Milestone 6 — PWA, Polish, E2E Testing & Documentation

- [x] 6.1 Configure `vite-plugin-pwa` manifest, SVG/PNG icons, and app-shell caching; implement separate online/offline and `/api/health` connectivity indicators.
- [x] 6.2 Implement Dexie/IndexedDB unsaved draft storage (`Draft — not saved to PostgreSQL`) and retry UX when API/database is unreachable.
- [x] 6.3 Complete UI polish, loading skeletons, toast notifications, `prefers-reduced-motion` support, keyboard navigation/focus traps, and mobile (`375px`) overflow audit.
- [x] 6.4 Implement Playwright E2E suite (`e2e/expense-happy-path.spec.ts`) covering setup, login, add/edit/soft-delete/undo, refresh persistence, budgets, recurring prefill, Excel download, JSON backup/restore, API-down draft preservation, keyboard nav, and mobile layout.
- [x] 6.5 Write `README.md`, `docs/BACKUP_AND_RECOVERY.md`, and finalize `ANTIGRAVITY_BUILD_NOTES.md` covering Windows PowerShell PG 17 setup, migrations, scripts, Excel/backup recovery, PWA behavior, HTTPS deployment, and troubleshooting.
- [x] 6.6 Run final verification suite: clean-DB `prisma migrate deploy` + `db:seed`, `lint`, `typecheck`, all Vitest unit/component/integration tests, Playwright E2E tests, and production builds (`build:web`, `build:api`).
