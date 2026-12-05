# Expense Tracker — Full Product & Engineering Specification for Antigravity

**Document version:** 3.0 — PostgreSQL edition  
**Updated:** 28 November 2026  
**Project type:** Full-stack personal expense management web application / PWA  
**Primary objective:** Build a complete, polished expense-tracking application using React, Node.js/Express, and PostgreSQL 17 as the authoritative data store. Include transaction management, a premium dashboard, analytics, budgets, recurring-expense templates, and one Excel workbook generated from database records. Reminders and messaging integrations are deferred to a later version.

---

## 0. Instructions for the coding agent

Treat this document as the source of truth for requirements and implementation decisions. Inspect the existing workspace before creating or replacing files. Preserve useful existing work. If the workspace is empty, initialize the full-stack project using the structure below. Build a working application, not just a plan, mockup, or scaffold.

### Non-negotiable constraints

1. Use **PostgreSQL 17** as the primary source of truth. Use the newest available PostgreSQL 17 minor release (currently 17.12 as of 28 November 2026); do not target an obsolete patch release. PostgreSQL 16 is a supported fallback if PostgreSQL 17 is unavailable in the user's environment. PostgreSQL 17 is supported upstream through November 2029. See the official versioning policy: https://www.postgresql.org/support/versioning/.
2. Use a React + Vite + TypeScript frontend and a Node.js + Express + TypeScript backend. All database access must go through the backend API; never connect directly to PostgreSQL from browser code.
3. Use Prisma ORM and committed database migrations for schema management. A `prisma migrate` workflow must work from a clean database. Do not use runtime auto-sync or destructive schema resets in normal development or production.
4. No WhatsApp, SMS, email, calendar, push, or other reminder/notification integration in v1. Do not create reminder pages, schedulers, messaging settings, notification logs, or dependencies for those features.
5. No paid AI/API dependency is required for core functionality. Core expense entry, dashboard, analytics, budgets, recurring templates, PostgreSQL persistence, and Excel export must work without external data APIs.
6. Store the authoritative expense data in PostgreSQL. Browser IndexedDB may be used only for unsaved form drafts, UI preferences/cache, and optional offline drafts; it must not be presented as the primary database or as the source of truth.
7. Keep one canonical workbook name: **`ExpenseTracker.xlsx`**. Generate it from PostgreSQL records. Provide a reliable download endpoint in every supported browser and optional direct save to a user-selected file when the browser supports it. The workbook is an export/mirror, not the source of truth.
8. Do not invent spending records or insights in production. Demo data may only be added by an explicit “Load sample data” action, clearly separated from real data.
9. Implement authentication before exposing personal expense APIs. For this single-user personal version, disable public registration and provide a secure first-run admin setup flow or documented local seed command. Protect all expense/data endpoints.
10. Do not commit `.env`, database passwords, session secrets, production URLs containing credentials, or real user exports. Provide `.env.example` only.
11. Every visible page and control must work. No placeholder routes, dead buttons, fake sync states, or claims that data was saved before the database confirms success.
12. Implement in the milestone order in Section 15. Run tests, type-checking, linting, migrations against a clean database, and a production build before handoff.
13. Avoid unnecessary scope. Reminders are a future enhancement and must not delay or complicate this release.

If a browser feature is unsupported, provide a visible fallback. If the API/database is unavailable, do not claim a transaction was saved. Preserve form contents and clearly explain how to retry.

---

## 1. Product summary

Build a polished full-stack personal expense tracker that lets one person:

- Record an expense quickly from a mobile or desktop browser.
- Save all records centrally in PostgreSQL and access them from different devices using the same secure account.
- View daily, weekly, monthly, and custom-period spending.
- Search, filter, sort, edit, duplicate, and delete transactions.
- Categorize expenses and record payment method, item, amount, date, merchant, quantity, and notes.
- Set monthly and category budgets.
- Review trends and payment-method/category breakdowns.
- Maintain a single `ExpenseTracker.xlsx` export/mirror generated from committed database records.
- Download and restore a JSON backup through a validated, authenticated workflow.
- Install the application as a PWA; the app shell may be cached for offline launch, but saving a transaction requires confirmation from the backend/database.
- Use all core functions without a messaging integration or paid data API.

### Primary product principle

**Recording an expense must be faster than thinking about whether to record it.** The quick-entry path should be obvious, mobile-friendly, keyboard-accessible, and require as few fields as possible while keeping the record useful.

### Target user

A single individual managing personal day-to-day expenses, primarily in India and using INR. The default timezone is `Asia/Kolkata`. Currency and timezone must be configurable so they are not hard-coded throughout business logic.

### Product tone

Premium, calm, private, practical, and trustworthy. This is a finance utility, not a flashy marketing page.

---
## 2. Critical architecture decisions

### 2.1 Full-stack architecture; PostgreSQL is authoritative

Use three main runtime parts:

- **Frontend:** React + Vite + TypeScript. Renders the interface, validates input for usability, and calls the backend API.
- **Backend:** Node.js + Express + TypeScript. Enforces authentication, authorization, business validation, transactions, reporting rules, exports, and audit-safe mutations.
- **Database:** PostgreSQL 17. Stores users, expenses, categories, budgets, recurring templates, settings, and relevant metadata.

All writes and reads of committed expense data must go through the backend. The frontend must never contain a database connection string or connect directly to PostgreSQL. The database is the single source of truth, so data appears across devices after signing in to the same deployed app.

### 2.2 PostgreSQL version decision

Use **PostgreSQL 17**, on the latest available 17.x minor release. The PostgreSQL project's version policy lists 17 as supported through 8 November 2029; as of this document date, the latest listed 17.x minor release is 17.12. Official reference: https://www.postgresql.org/support/versioning/ and https://www.postgresql.org/docs/17/.

PostgreSQL 16 is an acceptable fallback if the existing installation/managed host only offers 16, but do not use 16 and 17 as separate development targets. The committed migrations must work on PostgreSQL 17 and should avoid unnecessary version-specific features. Do not require a PostgreSQL 19 upgrade just because it exists; PostgreSQL 17 is the requested, stable target.

### 2.3 Database schema and migrations

Use Prisma ORM with an explicit `schema.prisma` and checked-in migration history. Build the schema around UUID primary keys, foreign keys, indexes, `CHECK` constraints where appropriate, and transactions for multi-row operations. Use PostgreSQL `BIGINT` minor-unit columns (paise for INR) for exact money storage; convert and validate values explicitly at the API boundary so JavaScript floating-point arithmetic is not used for persisted money calculations.

Required tables/entities:
- `User` — private account and password hash.
- `Session` or server-side session store — secure authenticated sessions with expiration.
- `Expense` — transaction record with date, amount, category and payment method.
- `Category` — default and user-defined expense categories.
- `Budget` — monthly overall/category budget limits.
- `RecurringExpenseTemplate` — templates that prefill a form but never create a transaction silently.
- `UserSettings` — currency, timezone, theme and preferences.
- `AuditEvent` (minimal) — optional security-relevant/restore events; do not log sensitive notes or passwords.

Do not store file-system paths to a user's local workbook as server-side global settings. The browser's local Excel file handle, when available, is device/browser-specific.

### 2.4 Excel workbook is a generated export/mirror

The canonical workbook filename is `ExpenseTracker.xlsx`. The backend generates the workbook from a consistent database snapshot using ExcelJS and provides it as an authenticated download. The Reports page should also offer an optional “Save/update a local master workbook” flow using the browser File System Access API where supported: fetch the latest generated workbook and write its bytes to the user-selected file after explicit permission. In browsers without supported direct file writes, download the latest workbook and let the user replace the previous local copy.

The server does not assume it can write to an arbitrary path on the user's computer. Do not use a server's temporary filesystem as durable master-file storage. Database transactions are authoritative; every workbook is regenerable from PostgreSQL. Imported spreadsheets must be previewed and validated before any database changes.

### 2.5 Offline behavior

Cache the static app shell and optionally cache read-only summaries for a short period. A transaction must only display as **Saved** after the API reports successful database commit. The app may store an unsaved draft locally while offline and let the user retry when connectivity returns, but label it `Draft — not saved to PostgreSQL`. Do not queue ambiguous offline edits/deletes silently in v1. Never tell the user that an offline-only draft is permanently saved.

### 2.6 Authentication and privacy

This is a single-user personal app in v1, but it may be deployed to the internet. Implement a login page and secure server-side sessions using `HttpOnly`, `Secure` in production, and appropriate `SameSite` cookie settings. Passwords must be hashed using Argon2id or bcrypt with a current safe work factor; never store plain-text passwords. Disable public registration. Provide a one-time initial account setup that is only available when no user exists, or a documented CLI seed command. Once the account exists, setup must be disabled. Apply rate limits to login/setup routes, Helmet security headers, request validation, parameterized database access, and strict CORS/origin configuration.

For the simplest same-origin deployment, route `/api/*` to the Express backend and serve the React frontend from the same origin or configure explicit trusted origins. Protect state-changing requests against CSRF using same-site cookies plus an explicit origin/CSRF strategy. Never place authentication secrets in localStorage.

### 2.7 Reminders and integrations are deferred

Reminders are intentionally **not part of this release**. Do not create a Reminders page, calendar file generator, messaging link helper, notification scheduler, browser push subscription, webhook, WhatsApp integration, or related preferences/logs. Keep the core modules modular so reminders can be introduced later without changing expense storage or analytics. Do not add unused interfaces, placeholder buttons, environment variables, or dependencies for that future module in v1.

---

## 3. Scope and prioritization

### MVP / P0 — all must be functional before handoff

1. Secure single-user authentication with a one-time setup path and protected routes/API.
2. PostgreSQL 17 persistence through Express API and Prisma migrations.
3. Premium responsive dashboard with real database-derived metrics.
4. Create, view, edit, soft-delete/restore if implemented, and duplicate expense transactions.
5. Transaction history with server-side search, filters, sorting, pagination and filtered totals.
6. Daily, weekly, monthly and custom date-range summaries, calculated consistently.
7. Category management and payment-method management/default lists.
8. Overall monthly budget and optional category-level budgets, with progress and in-app overspending indicators.
9. Recurring expense templates that prefill a form; never silently create actual expenses.
10. Excel workbook generation from PostgreSQL, secure download, optional browser direct-save, import preview, and clear workbook status.
11. JSON backup and validated restore with merge/replace workflows and transactions.
12. Quick-add presets and duplicate-last-expense to reduce repeated typing.
13. Light/dark/system theme and settings for currency, timezone, date format and week start.
14. PWA installability and app-shell caching, with clear online/offline and API-connection status.
15. Accessible forms, validation, empty/loading/error states, API error handling, and tests for core workflows.
16. Environment configuration, database migrations, development setup, deployment guidance, and safe backup/restore instructions.
17. Every visible page and control must be implemented and usable; no placeholder routes or dead buttons.

### Optional enhancements — only after all P0 requirements pass

- CSV import/export if implemented safely alongside XLSX support.
- Additional trend views and calendar/heatmap view.
- Optional receipt attachments with size/type limits and a deliberate storage strategy.
- More detailed audit history for edits and deletions.

### Future versions — explicitly out of v1

- WhatsApp, email, SMS, calendar, push reminders and any messaging integration.
- Bank-account scraping, SMS reading, UPI payment access, or bank integrations.
- Multi-user collaboration and public self-registration.
- Automatic cloud backup to a third-party storage provider.
- AI-generated financial advice or AI APIs.
- Investment, lending, tax filing, or accounting compliance features.

Do not spend time on optional enhancements until all P0 workflows, database integrity, account protection, Excel export, and restore paths are correct.

---

## 4. Information architecture and pages

Use a persistent desktop sidebar and a compact mobile bottom navigation. The primary `Add Expense` action should always be easy to reach.

### 4.1 Overview / Dashboard — `/`

Purpose: answer “How much did I spend, and where did it go?” immediately.

Elements:
- Greeting and current date based on the configured timezone.
- Authenticated application shell; if the session is invalid, redirect to Login without exposing private data.
- Period selector: Today, 7 days, This month, Last month, Custom.
- Main metric cards:
  - Spent today.
  - Spent this month.
  - Daily average for the selected period (exclude future dates).
  - Budget remaining, when budgets have been configured; otherwise show a helpful setup prompt.
- Spending trend chart (daily values for the selected period).
- Category breakdown (donut/pie or sorted bar chart, with accessible legend).
- Payment-method breakdown.
- Recent transactions (latest 5–10) with item, category, amount, date, payment method, and quick edit.
- `Add expense` primary action.
- `No expenses yet` state with call to action; do not render fake sample data automatically.
- Clear database connection/status indicator and Excel status chip: `Ready to export`, `Local workbook updated`, `Download-only`, or `Export failed`. Distinguish backend availability from local workbook write permission.

Calculations must come from real PostgreSQL records returned by the backend, never constants or demo-only arrays.

### 4.2 Add Expense — `/expenses/new` or quick-entry modal

The quick-entry route must work well on a phone and support keyboard navigation.

**Required fields:**
- Expense date (defaults to today in configured timezone).
- Item/product/description.
- Total amount paid, in configured currency; positive decimal greater than zero.
- Category.
- Payment method.

**Optional fields:**
- Merchant/shop.
- Quantity (positive number; default 1).
- Unit price (optional). If the user enters both unit price and quantity, show the calculated amount and ask the user to confirm/update the total. Do not create conflicting totals.
- Notes.
- Tags (optional; can be deferred to P1).
- Receipt attachment (P1 only).

**Payment methods (default list):** UPI, Cash, Debit card, Credit card, Net banking, Wallet, Bank transfer, Other.

**Default categories (editable/archivable):** Food & groceries, Transport, Shopping, Bills & utilities, Rent & housing, Health, Education, Entertainment, Personal care, Travel, Gifts & donations, Subscriptions, Household, Other.

Interaction requirements:
- Save button disabled until valid.
- Pressing Enter must not unexpectedly submit from a multiline Notes field; respect standard form semantics.
- On submit, send a validated request to the backend. Only after PostgreSQL commits and the API returns success should the app show `Expense saved`.
- Excel is regenerated on demand from PostgreSQL. If an optional local workbook is connected, refresh it after the database save; if writing fails, show `Expense saved to database; local Excel file needs attention`, not a generic failure suggesting the transaction was lost. The server-side record must remain unaffected by a local file-write failure.
- Allow `Save & add another` and `Save & return to dashboard`.
- Preserve form content if the user dismisses a form with unsaved changes; ask before discarding.
- Prevent duplicate saves from double-clicks and handle repeated requests idempotently within the client.

### 4.3 Transactions — `/transactions`

Features:
- Paginated or virtualized table/list depending on data volume.
- Search by item, merchant, note, or tag.
- Filters: date range, category, payment method, amount min/max.
- Sort by date, amount, item, category, and payment method.
- Edit transaction.
- Delete transaction with confirmation; include Undo for a short period if reliably implemented.
- Quick duplicate action that copies fields but uses today's date and does not save until the user confirms.
- Clear active-filter chips and one-click reset.
- Display total and transaction count for the currently filtered results, calculated server-side when pagination/filtering applies to the full result set.
- On mobile, use transaction cards instead of squeezing a wide desktop table into the screen.

### 4.4 Analytics — `/analytics`

Features:
- Date-range selector.
- Daily spending trend.
- Monthly trend for the last 6 or 12 months.
- Category totals and percentage of total spend.
- Payment-method distribution.
- Highest-spending day.
- Average spending per active/calendar day (label the definition clearly).
- Previous-period comparison with percentage and absolute difference; handle zero baseline without division errors.
- Top merchants if merchants exist.
- Empty states if there is insufficient history.

Do not label an estimate as a prediction. No financial advice or “AI insight” claims in v1.

### 4.5 Budgets — `/budgets`

- Monthly overall budget.
- Optional category budgets.
- Current spending vs limit and remaining amount.
- Configurable thresholds (e.g. 75%, 90%, 100%).
- Over-budget categories highlighted accessibly; do not use color alone to convey status.
- Budget periods use the configured timezone and selected month.
- Budget alerts are shown inside the app only; no external notifications are part of v1.

### 4.6 Recurring expenses — `/recurring`

- Define a template: name, typical amount, category, payment method, recurrence interval, next due date, notes.
- Display upcoming/past-due templates.
- `Add as expense` must open a prefilled form; user confirms before saving.
- Never silently create actual transactions from templates.

### 4.7 Reports & Excel — `/reports`

This is the main data-safety and export page. All exports derive from authenticated PostgreSQL records.

Show:
- Database connection/health state in plain language (never expose connection strings or SQL errors).
- Canonical workbook filename: `ExpenseTracker.xlsx`.
- Last workbook download/local-save time stored as local UI metadata where practical; clearly distinguish a downloaded/exported file from a connected local file.
- Number of transactions and date range included in the generated workbook.
- `Download latest Excel` — always available when the backend is reachable.
- `Save/update local master workbook` where File System Access API is supported; user chooses the target file and grants permission.
- `Reconnect local Excel file` when browser permission has expired or been revoked.
- `Download JSON backup` generated from a consistent database snapshot.
- `Restore from JSON backup` with preview and explicit confirmation.
- `Import Excel workbook` for a workbook created by this app, with duplicate/conflict preview before any database changes.
- Optional `Export CSV` only if added after the main flows work.
- Last export/import error in plain language, plus retry.
- Explain that manual edits made directly in a downloaded Excel file are not automatically reflected in PostgreSQL. Import must be deliberate and previewed.

Safety behavior:
- Require authentication for all export/restore endpoints.
- Do not overwrite a local workbook until the user has explicitly selected it and confirmed replacement. Offer a backup/download first.
- Make the server create a consistent snapshot and stream the finished workbook only after generation succeeds.
- For restore/import, validate every row, preview new/duplicate/conflicting records, and commit changes in a database transaction. If validation or commit fails, no partial import should remain.
- Do not claim that an export was downloaded or written to a local file until the relevant operation completes.
- Never store a user's local file path on the server. Browser file handles, if retained, are device/browser-specific and should be held locally only.

### 4.8 Settings — `/settings`

- Currency (default INR / ₹; persist the ISO currency code).
- Timezone (default `Asia/Kolkata`).
- Start of week (default Monday).
- Date format.
- Light / Dark / System appearance.
- Default category and payment method.
- Dashboard default date range.
- Account section: change password, logout, active session status.
- Data protection information, last successful database backup note if administratively available, and safe export/restore links.
- Excel behavior and local file permission status (stored locally in the current browser where needed).
- App version and links to privacy/data documentation.

`Clear all data` means deleting the authenticated user's application records, not dropping the PostgreSQL database. Require password re-authentication, typed confirmation (e.g. type `DELETE`), and a fresh JSON/Excel export first. The backend must scope the operation to the authenticated user and execute it in a database transaction. Do not expose any database-wide destructive function through the UI.

## 5. Data model and PostgreSQL schema

Use PostgreSQL 17 and Prisma ORM. Commit Prisma migrations and keep the development database reproducible. Use UUIDs for primary keys; foreign keys and unique constraints must enforce data integrity. The API exposes camelCase DTOs while Prisma/database fields can use mapped snake_case names. Every data query must be scoped to the authenticated `userId`.

Use integer minor units for currency. For INR, `amountMinor` is paise. PostgreSQL `BIGINT` maps to JavaScript `bigint` in Prisma, which cannot be serialized directly by `JSON.stringify`; add an explicit API DTO mapper that returns safe integer numbers or decimal strings and validates safe ranges. Prefer a documented API format such as `amountMinor` as an integer JSON number only while `Number.isSafeInteger` is true; reject values outside the supported safe range. Never use floating point for persisted money or server-side totals.

### 5.1 Expense record

```ts
export type PaymentMethod =
  | 'UPI' | 'Cash' | 'Debit card' | 'Credit card'
  | 'Net banking' | 'Wallet' | 'Bank transfer' | 'Other';

export interface ExpenseDto {
  id: string;
  expenseDate: string;       // YYYY-MM-DD in user's configured timezone
  itemName: string;
  amountMinor: number;       // integer paise for INR; API validates safe range
  currency: string;          // ISO 4217, default INR
  categoryId: string;
  paymentMethod: PaymentMethod;
  quantity?: number;
  unitPriceMinor?: number;
  merchant?: string;
  notes?: string;
  createdAt: string;         // UTC ISO timestamp
  updatedAt: string;
  deletedAt?: string | null;
  source: 'manual' | 'recurring-template' | 'import';
}
```

Database requirements for `Expense`:
- `id UUID PRIMARY KEY`.
- `user_id UUID NOT NULL REFERENCES users(id)`.
- `expense_date DATE NOT NULL`.
- `item_name VARCHAR(160) NOT NULL`.
- `amount_minor BIGINT NOT NULL CHECK (amount_minor > 0)`.
- `currency CHAR(3) NOT NULL DEFAULT 'INR'`.
- `category_id UUID NOT NULL REFERENCES categories(id)`.
- `payment_method` constrained to the allowed values.
- Optional `quantity NUMERIC(12,3)` and `unit_price_minor BIGINT` with positive-value checks when present.
- Optional `merchant VARCHAR(160)`, `notes VARCHAR(2000)`.
- `source`, `created_at TIMESTAMPTZ NOT NULL`, `updated_at TIMESTAMPTZ NOT NULL`, and optional `deleted_at TIMESTAMPTZ`.
- Indexes on `(user_id, expense_date DESC)`, `(user_id, category_id, expense_date)`, `(user_id, payment_method, expense_date)`, and any search fields needed by actual query plans.
- Use transactions for create/update/import. Editing retains `id` and `createdAt`, and updates `updatedAt`.

### 5.2 User and session

`User` contains UUID id, unique normalized email/username, password hash, created/updated timestamps, and account status. No public registration. `Session` stores only a hash of a random session token or uses a well-maintained server-side session store; it has user ID, expiry and creation timestamps. Revoke sessions on logout/password changes. Never return password hashes or raw session secrets from APIs.

### 5.3 Category

```ts
export interface ExpenseCategory {
  id: string;
  name: string;
  icon: string;
  colorToken: string;
  isDefault: boolean;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
}
```

Each category is owned by a user or seeded as their own default. Enforce uniqueness for normalized category name per user. When a category is used by expenses, archive it instead of hard-deleting it. Never let one user reference another user's category.

### 5.4 Budget

```ts
export interface Budget {
  id: string;
  month: string;          // YYYY-MM
  categoryId?: string;    // absent/null = overall budget
  limitMinor: number;
  currency: string;
  createdAt: string;
  updatedAt: string;
}
```

Enforce uniqueness for `(user_id, month, category_id)` including one overall budget per month. Use a suitable partial unique index for overall budgets where `category_id IS NULL`, or model overall/category scope explicitly so PostgreSQL uniqueness behaves as intended. `limit_minor` must be positive.

### 5.5 Recurring template

```ts
export interface RecurringExpenseTemplate {
  id: string;
  title: string;
  suggestedAmountMinor: number;
  currency: string;
  categoryId: string;
  paymentMethod: PaymentMethod;
  interval: 'weekly' | 'monthly' | 'yearly';
  nextDueDate: string;
  notes?: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}
```

Recurring templates are data-entry helpers only. Do not build a scheduler or automatically create expenses from a template.

### 5.6 Settings and import/export metadata

Persist account-specific settings in `UserSettings`: currency, timezone, week start, date format, theme, and dashboard defaults. Keep local file-handle metadata in the browser, not as a global server-side path. Export activity timestamps may be stored client-side for UI convenience; durable server logs should avoid sensitive content. Add an `AuditEvent` table only for minimal relevant events such as restore/import, clear-data and authentication changes.

### 5.7 Prisma schema and migration deliverables

The implementation must include:
- `prisma/schema.prisma` with all required models, mappings, indexes and relations.
- At least one initial migration under `prisma/migrations/`.
- A seed/first-run setup command for the one user and default category records; never include a real password in source control.
- `npm run db:migrate`, `npm run db:deploy`, `npm run db:seed` (or documented equivalents), and `npm run db:studio` for local development if Prisma Studio is used.
- A clean-database test that applies all migrations successfully.

### 5.8 Validation rules

- `itemName`: required after trim; max 160 characters.
- `expenseDate`: valid date; no implicit conversion caused by UTC offsets.
- `amountMinor`: positive safe integer; support paise.
- `categoryId`: must belong to the authenticated user and be active or historically valid.
- `paymentMethod`: one of the allowlisted values.
- Quantity, if specified, must be greater than zero; `unitPriceMinor`, if specified, must be positive.
- Notes and merchant must have reasonable max lengths.
- All imported data must be validated before it is committed.
- Use Zod at the API boundary plus database constraints as a second line of defense.
- Treat imported XLSX/JSON content as untrusted data, not executable HTML or SQL.

---

## 6. Expense and reporting rules

These rules must be implemented in a single reusable calculation layer, not duplicated inside components.

1. All chart and total calculations use committed PostgreSQL records returned by authorized backend queries, excluding soft-deleted records if soft deletion is used.
2. The selected date range uses the configured timezone and inclusive local date boundaries.
3. `Today's total` includes all expenses with `expenseDate` equal to today's date in the configured timezone.
4. `This month's total` includes records from the first through last calendar day of the selected month.
5. Average daily spend is `sum / number of calendar days included in the selected period that have elapsed`; label this definition. Do not divide by a zero-day range.
6. Category share is `category total / period total`; when period total is zero, show an empty state rather than NaN.
7. Month-over-month comparison must handle a zero previous-period total gracefully; do not show Infinity or misleading percentages.
8. Sorting by date must be consistent; use date plus timestamp/id as a tie-breaker.
9. Excel totals and dashboard totals must derive from the same PostgreSQL records and shared reporting rules and match to the currency's minor unit.
10. The app stores **total amount paid** as the canonical amount. Quantity and unit price are supporting fields; do not multiply them twice or silently overwrite a manually entered total.
11. Expenses are not automatically assumed to be payments from a particular bank or account. Payment method is descriptive metadata only.
12. Do not include income in expense totals. If income is ever added, model it separately rather than allowing negative expenses.

---

## 7. Excel workbook specification

Filename: `ExpenseTracker.xlsx`.

Generate the workbook using ExcelJS in the Node.js backend from a consistent PostgreSQL snapshot. Keep the workbook layout versioned so later releases can update it safely. The authenticated export endpoint returns a completed `.xlsx` download. Use one workbook with these worksheets:

### Sheet 1 — `Transactions`

One row per expense. Required columns, in this order:

1. Expense ID
2. Expense Date
3. Item / Product
4. Category
5. Quantity
6. Unit Price
7. Total Amount
8. Currency
9. Payment Method
10. Merchant
11. Notes
12. Created At
13. Updated At
14. Source

Formatting:
- Freeze first row.
- Autofilter on all table columns.
- Bold, high-contrast header.
- Dates stored as Excel date values and formatted consistently.
- Amount and unit-price columns stored as numeric values, not strings with `₹` characters; apply number format such as `₹#,##0.00` for INR.
- Appropriate column widths; wrap long Notes values.
- Unique expense IDs remain present to support duplicate detection on import.
- Do not generate formula-dependent data as plain text.

### Sheet 2 — `Monthly Summary`

Columns: Month, Total Expenses, Calendar Days Elapsed, Average per Day, Transaction Count, Highest Single Expense.

Generate values from the same PostgreSQL snapshot used to build the workbook, or use formulas only where they remain correct after opening in Excel. Prefer deterministic values calculated by the backend and clearly mark the sheet as generated by Expense Tracker.

### Sheet 3 — `Category Summary`

Columns: Selected Period, Category, Total Amount, Share of Total, Transaction Count. If the workbook has no transactions, still include the headers and an explanatory empty row/note.

### Sheet 4 — `Payment Methods`

Columns: Selected Period, Payment Method, Total Amount, Share of Total, Transaction Count.

### Sheet 5 — `Budgets`

Include month, category or `Overall`, budget limit, actual spend, remaining, and status. If budgets have not been configured, show an explanation rather than fabricated values.

### Sheet 6 — `App Metadata`

Include workbook schema version, generated timestamp, currency, timezone, transaction count, and a note that PostgreSQL is the live app source of truth. Do not include a private file path or unnecessary browser details.

### Workbook write process

1. Backend opens a consistent database transaction/snapshot and fetches the authenticated user's records.
2. Generate the complete workbook in memory on the backend.
3. Return the file only after workbook generation succeeds; stream it with the correct XLSX content type and a safe filename.
4. If the user connects a local workbook in a supported browser, the frontend fetches the generated bytes and writes them to the explicitly selected file; this operation is separate from the database save.
5. If local file writing fails, preserve all PostgreSQL records and offer download/retry.
6. Do not create overlapping local workbook writes; track local file status only in the browser that owns the file handle.
7. On import, compare stable Expense IDs and relevant fields. Show counts of new, duplicate, and conflicting records before committing; apply accepted changes in one database transaction. Never merge silently.

### Direct-file access and fallback

Feature-detect the browser's file picker and write methods at runtime. The File System Access API is not supported uniformly and requires a secure context in supported environments. A permission may need to be requested again after reloading. Handle `NotAllowedError`, `AbortError`, permission denial, and write failure with friendly messages.

Never make the application depend on local Excel file access. PostgreSQL saving and workbook downloads must work without the File System Access API.

---

## 8. Backup, restore, and data-loss protection

PostgreSQL is the source of truth. JSON and Excel exports are portable user-controlled backups; they do not replace regular database backups for a deployed instance.

### JSON backup

Provide an authenticated `Download JSON backup` endpoint that exports:
- `formatVersion` and export timestamp;
- app/schema version;
- the authenticated user's settings;
- categories;
- expenses, including stable IDs and created/updated timestamps;
- budgets and recurring templates;
- no password hash, session ID, session token, secret, or internal database connection information.

Use a recognizable filename such as `ExpenseTracker-backup-YYYY-MM-DD.json`. Generate from a consistent database snapshot.

### Restore flow

1. User selects a JSON backup or an XLSX workbook produced by this app.
2. Upload to a preview endpoint or parse it client-side for preview; never mutate data during preview.
3. Validate format version, row counts, amounts, dates, category references, maximum file size, and all fields.
4. Show date range, transaction count, categories, new IDs, duplicate IDs, and conflicts.
5. Offer **Replace current data** or **Merge by Expense ID** when the import format supports it.
6. Before replacement, require password re-authentication and confirmation, and offer a fresh JSON/Excel export first.
7. Apply the accepted change in a PostgreSQL transaction. If any validation or database step fails, roll back the full import.
8. Return a summary of inserted, skipped, updated and rejected records.
9. Regenerate future Excel exports from the new database state; no local file operation is presumed to have succeeded.

For security, imported records belong to the authenticated user regardless of user IDs in the import file. Ignore or remap any user ID in the backup; never permit cross-user ownership changes.

### Database backups and recovery

Document a regular PostgreSQL backup strategy:
- For local development, `pg_dump` in custom format and a tested `pg_restore` procedure.
- For a hosted database, use the provider's supported automated backups where available and confirm the retention window/restore procedure.
- Never commit `.dump`, `.sql`, workbook, or JSON backup files containing real expenses to Git.
- Test a restore to a separate development database before relying on a backup.
- Do not claim database backups are automatic unless the selected host/configuration actually provides them.

### Local browser storage

IndexedDB may keep unsaved drafts and short-lived UI cache only. Show `Your saved expenses are stored in PostgreSQL. Unsaved drafts may be stored in this browser.` Do not describe database records as browser-only. When the server cannot be reached, show a clear connection banner and preserve the draft without marking it as saved.

## 9. Premium visual and interaction design

### Design direction

Create a modern premium finance dashboard with a calm neutral foundation and restrained emerald/teal accents. Offer a polished light theme and dark theme. Prefer refined typography, clear spacing, soft borders, slight elevation, rounded cards, subtle transitions, and high-quality charts.

Do not overuse gradients, glassmorphism, neon, large hero sections, or decorative animations. This is a daily-use utility. Visual hierarchy and legibility matter more than effects.

### Layout

**Desktop:**
- Fixed or sticky left sidebar with compact app logo/name.
- Navigation: Overview, Transactions, Analytics, Budgets, Recurring, Reports & Excel, Settings.
- Top bar with current period, theme toggle, data status, and an Add Expense CTA.
- Main content constrained to a readable maximum width.

**Mobile:**
- Compact header.
- Four or five bottom-nav destinations; overflow destinations grouped under More.
- Sticky or prominently placed `+ Add Expense` action.
- Forms use large tap targets, appropriate mobile input types, and no tiny controls.
- Transactions become cards, not a horizontally overflowing table.

### Reusable UI components

- `AppShell`, `Sidebar`, `MobileNavigation`, `TopBar`.
- `PageHeader`, `MetricCard`, `DateRangePicker`.
- `MoneyText`, `AmountInput`, `DateInput`, `CategorySelect`, `PaymentMethodSelect`.
- `ExpenseForm`, `ExpenseRow`, `ExpenseCard`, `ExpenseList`.
- `ChartCard`, `EmptyState`, `ErrorState`, `LoadingSkeleton`, `ConfirmDialog`, `Toast`.
- `ExcelStatusBadge`, `SyncStatusPanel`, `BackupPanel`.

### Motion

Use lightweight transitions for menus, modals, chart entry, card hover, and save confirmation. Respect `prefers-reduced-motion`. Never animate amounts in a way that makes them hard to read, and do not delay form submission for an animation.

### Accessibility

- Use semantic landmarks and headings.
- Full keyboard navigation and visible focus rings.
- Correct labels for every field.
- Dialog focus management and Escape behavior.
- Sufficient contrast in both themes.
- Charts must have textual summaries/legends so information is not conveyed only by color.
- Avoid color-only budget states.
- Respect reduced motion.

---

## 10. PWA and offline behavior

Use Vite plus a maintained PWA plugin/service-worker setup. The deployed site must use HTTPS.

Features:
- Web app manifest with app name, short name, icons, theme/background colors, and `display: standalone`.
- Cache the application shell and static assets for offline launch after the first successful load.
- Show online/offline state and API-connection state separately.
- When the API is reachable, allow full expense entry, query, editing, reporting and exporting.
- When offline, allow viewing a clearly marked cached read-only snapshot if implemented and editing locally saved drafts; do not claim cached summaries are current.
- Do not show an expense as saved until PostgreSQL confirms the commit.
- Retain unsaved form values on a network error; give a Retry action. If storing the draft in IndexedDB, label it `Draft — not saved to PostgreSQL`.
- Local Excel direct-write may fail offline or when permission is missing; offer a later retry/download.
- Do not implement scheduled notifications or background reminders in v1. The service worker is for app-shell caching only.

Offline create/edit/delete synchronization is not required in the MVP. Do not implement a silent mutation queue that could overwrite newer server records. If adding an offline queue later, use client-generated idempotency keys, version checks, explicit conflict handling and visible sync status.

## 11. Technical stack and coding standards

### Frontend

- React
- Vite
- TypeScript with strict mode
- React Router
- CSS Modules or organized custom CSS with CSS variables; do not require Tailwind
- Recharts for charts
- Lucide React for icons
- React Hook Form + Zod for form handling and validation
- date-fns for date utilities; consistently apply configured timezone rules
- TanStack Query (React Query) for API fetching, loading/error state and cache invalidation
- `fetch` or a small typed API client; send same-origin session cookies with `credentials: 'include'`
- Dexie/IndexedDB only if used for unsaved drafts or UI cache, never as source of truth
- vite-plugin-pwa or equivalent maintained PWA setup
- Vitest + React Testing Library for unit/component tests
- Playwright for key end-to-end flows if available

### Backend

- Node.js LTS supported by selected packages
- Express + TypeScript
- Prisma ORM and Prisma Migrate
- PostgreSQL 17 (latest available 17.x minor patch release)
- Zod for request validation
- Argon2id or bcrypt for password hashing
- Secure server-side cookie session implementation; do not store session secrets in localStorage
- Helmet, rate limiting on authentication endpoints, strict CORS/origin policy, and structured logging with secret redaction
- ExcelJS for XLSX generation and parsing/import validation
- `pg` only where a justified low-level operation is needed; prefer Prisma for app queries and migrations
- Vitest or Jest for backend/unit tests; Supertest for API integration tests

### Required scripts (names may be aligned across root/workspaces)

- `dev` — starts frontend and backend locally.
- `dev:web` — starts Vite.
- `dev:api` — starts Express API.
- `build` / `build:web` / `build:api` — production builds.
- `lint` — lint frontend and backend.
- `typecheck` — TypeScript checks for both applications.
- `test` — unit and integration tests.
- `test:e2e` — key browser flows where configured.
- `db:migrate` — local development migrations.
- `db:deploy` — apply committed migrations to a non-development database.
- `db:seed` — seed default categories and the initial account only via a safe setup procedure; never commit a production password.

### TypeScript and quality

- Enable strict mode across frontend and backend.
- Avoid `any`; validate all request payloads and imported file records.
- Keep domain/business logic outside React components and route handlers.
- Use a shared money conversion/formatting utility and never sum persisted currency using floating-point arithmetic on the backend.
- Use one date-range utility/reporting service for the dashboard, analytics and Excel summaries.
- Keep database access behind Prisma repositories/services, not scattered through route handlers.
- All database access is authenticated and scoped to the current user.
- Handle empty state, error state and loading state deliberately.
- Do not suppress TypeScript errors with broad `@ts-ignore` comments.
- Avoid adding dependencies for features that are not in scope.

## 12. Exact project structure

Use a clear monorepo so the frontend and backend share the same project while keeping runtime responsibilities separate. Small adjustments are allowed if they improve maintainability, but preserve the UI/domain/API/database/export separation.

```text
expense-tracker/
├── apps/
│   ├── web/
│   │   ├── public/
│   │   │   ├── favicon.svg
│   │   │   └── icons/
│   │   ├── src/
│   │   │   ├── app/ (App.tsx, router.tsx, providers.tsx)
│   │   │   ├── assets/
│   │   │   ├── components/
│   │   │   │   ├── layout/ (AppShell, Sidebar, TopBar, MobileNavigation)
│   │   │   │   ├── ui/ (Button, Dialog, EmptyState, Field, MoneyText, Toast)
│   │   │   │   ├── expenses/ (ExpenseForm, ExpenseList, ExpenseCard, ExpenseFilters)
│   │   │   │   ├── dashboard/ (MetricCard, SpendingTrendChart, CategoryBreakdownChart)
│   │   │   │   └── excel/ (ExcelStatusPanel, BackupPanel)
│   │   │   ├── pages/ (LoginPage, SetupPage, DashboardPage, TransactionsPage, AnalyticsPage,
│   │   │   │          BudgetsPage, RecurringPage, ReportsPage, SettingsPage, NotFoundPage)
│   │   │   ├── features/ (expenses, analytics, budgets, recurring, settings, auth)
│   │   │   ├── lib/ (api-client, currency, dates, validation, errors)
│   │   │   ├── excel/ (local-file-handle.service.ts only if direct local save is supported)
│   │   │   ├── styles/ (tokens.css, global.css, themes.css, utilities.css)
│   │   │   ├── tests/
│   │   │   ├── types/
│   │   │   ├── main.tsx
│   │   │   └── vite-env.d.ts
│   │   ├── index.html
│   │   └── vite.config.ts
│   └── api/
│       ├── src/
│       │   ├── app.ts
│       │   ├── server.ts
│       │   ├── config/ (env.ts, logger.ts)
│       │   ├── middleware/ (require-auth.ts, error-handler.ts, validate.ts, rate-limit.ts, csrf.ts)
│       │   ├── routes/ (auth.routes.ts, expenses.routes.ts, categories.routes.ts, budgets.routes.ts,
│       │   │           recurring.routes.ts, analytics.routes.ts, reports.routes.ts, settings.routes.ts, health.routes.ts)
│       │   ├── controllers/
│       │   ├── services/ (auth.service.ts, expense.service.ts, analytics.service.ts, budget.service.ts,
│       │   │             recurring.service.ts, export.service.ts, import.service.ts, backup.service.ts)
│       │   ├── repositories/ (expense.repository.ts, category.repository.ts, budget.repository.ts, settings.repository.ts)
│       │   ├── schemas/ (auth.schema.ts, expense.schema.ts, import.schema.ts, settings.schema.ts)
│       │   ├── lib/ (currency.ts, dates.ts, ids.ts, errors.ts, security.ts)
│       │   └── tests/ (service tests, API integration tests)
│       └── tsconfig.json
├── packages/
│   └── shared/ (shared DTOs, enums and API contract types; no database secrets)
├── prisma/
│   ├── schema.prisma
│   ├── migrations/
│   └── seed.ts
├── e2e/
│   └── expense-happy-path.spec.ts
├── .env.example
├── .gitignore
├── docker-compose.yml (optional local PostgreSQL 17 service)
├── package.json
├── tsconfig.base.json
├── README.md
└── ANTIGRAVITY_BUILD_NOTES.md
```

Do not create empty placeholder components just to match the tree. Implement each feature as its milestone arrives. If the workspace already has a useful structure, inspect and preserve it before refactoring.

### Environment variables

Provide `.env.example` containing placeholders only, including as applicable:

```dotenv
NODE_ENV=development
PORT=4000
WEB_ORIGIN=http://localhost:5173
DATABASE_URL=postgresql://expense_app:replace_me@localhost:5432/expense_tracker?schema=public
SESSION_SECRET=replace_with_long_random_secret
INITIAL_ADMIN_EMAIL=owner@example.com
INITIAL_ADMIN_PASSWORD=replace_with_unique_secret_or_leave_unset_for_cli_setup
```

Do not expose backend-only variables through Vite-prefixed `VITE_*` variables. Production must use managed secrets, not values committed to the repository.

## 13. Important workflows in detail

### Workflow A — First launch and account setup

1. Run PostgreSQL 17 and apply the Prisma migrations.
2. Create the initial owner account using a one-time server-side setup page or CLI seed/setup command. Public registration is disabled.
3. The setup route must be available only while no user exists; after creation, it becomes permanently unavailable unless an administrator intentionally resets the environment through documented local steps.
4. User logs in over HTTPS in production. Backend creates a secure, expiring server-side session.
5. Seed default categories and settings for this account idempotently; do not duplicate them on every restart.
6. Show onboarding explaining that saved expenses are stored in PostgreSQL and are available across devices on the same deployed instance. Offer optional Excel/JSON export setup, but do not block expense entry.
7. Route to Dashboard.

### Workflow B — Add expense

1. User opens Add Expense.
2. Date defaults from the configured timezone; amount starts empty.
3. Frontend validates fields for usability and sends a typed request to the API.
4. Backend authenticates the session, validates the payload with Zod, verifies category ownership, creates UUID/timestamps, and executes the database write.
5. Only after PostgreSQL commits does the API return the saved DTO.
6. Frontend invalidates/re-fetches dashboard, transaction and analytics queries as appropriate.
7. Show `Expense saved to PostgreSQL`. Do not imply the local workbook was updated just because the DB save succeeded.
8. The user can optionally write/download the latest Excel workbook from Reports.
9. If the API/database is unavailable, retain form values and optionally persist a local unsaved draft labelled `Draft — not saved to PostgreSQL`.

### Workflow C — Edit/delete expense

1. Load the existing expense through the authenticated API.
2. On update, backend validates the payload and verifies the record belongs to the current user.
3. Preserve `id` and `createdAt`; update `updatedAt`.
4. Commit to PostgreSQL; then invalidate related queries and refresh totals.
5. For deletion, confirm first. Prefer soft deletion with `deletedAt` and a restore option if implemented; all totals and exports exclude deleted rows. If hard deletion is chosen, make the confirmation explicit and ensure export/report queries are consistent.
6. A database error must leave the prior committed record intact and show an actionable error.

### Workflow D — Excel export / local master workbook

1. User opens Reports and clicks `Download latest Excel` or `Save/update local master workbook`.
2. The authenticated API reads a consistent snapshot from PostgreSQL.
3. Backend generates all workbook sheets with ExcelJS and returns `ExpenseTracker.xlsx`.
4. For direct local save, a supported browser asks the user to select a file and grant permission; frontend writes the generated bytes and confirms only after the stream closes.
5. Otherwise the browser downloads the file. User can replace the previous local copy.
6. Local file-write status is device/browser-specific. It must never be treated as server/database sync status.

### Workflow E — Restore/import

1. User selects a JSON backup or app-generated workbook.
2. Backend or trusted parser validates structure and produces a read-only import preview.
3. Show new records, duplicate IDs, changed records and invalid rows.
4. User chooses merge/skip or replace; require password re-authentication and confirmation for replace.
5. Backend re-validates all data and commits in one PostgreSQL transaction scoped to the current user.
6. Return an import summary and refresh dashboard queries. An invalid import must not partially mutate the database.

### Workflow F — Access from another device

1. Open the same deployed HTTPS URL on the other device.
2. Log in using the same account.
3. The app fetches the latest records from PostgreSQL; no manual JSON transfer is needed for normal use.
4. Local Excel file handles, UI caches and unsaved drafts do not sync between devices; download or connect a local workbook separately on each device if needed.

## 14. Error handling and status language

Use friendly, specific messages. Keep raw SQL, stack traces, secrets and filesystem paths out of user-visible errors.

| Situation | User-facing behavior |
|---|---|
| PostgreSQL transaction succeeds | `Expense saved to PostgreSQL.` |
| API/database unavailable | `Couldn't connect to your saved data. Your form is still here; retry when connected.` Do not show success. |
| Validation fails | Highlight the field and explain the allowed value; preserve form contents. |
| Session expires | Redirect to Login and explain that re-authentication is required; do not erase data. |
| Session cookie is rejected | Show a sign-in/session message; do not expose private data. |
| Category belongs to another user or is invalid | Reject on server; return a safe validation error. |
| Excel generation fails | `Your expenses are safe in PostgreSQL. Excel export failed; try again.` |
| Local file handle permission expires | `Reconnect your Excel file or download a fresh copy.` |
| User cancels file picker | Treat as cancellation, not a fatal error. |
| Browser lacks File System Access API | Show `Download-only mode`; data/API still work. |
| Restore file invalid | Reject before mutation and show the validation issue. |
| Duplicate ID in import | Show duplicates/conflicts and require the user to choose how to handle them. |
| Dashboard has no expenses | Helpful empty state; do not show fabricated charts. |
| Database backup/restore fails | Do not claim success; log a redacted server-side diagnostic and provide a safe next step. |
| Clear-data requested | Require re-authentication, backup, typed confirmation and server-side ownership scoping. |

Backend errors should use a consistent response envelope, for example `{ "error": { "code": "VALIDATION_ERROR", "message": "Check the highlighted fields.", "fields": {} } }`. Never send SQL statements, stack traces or environment values to clients. Add request IDs for troubleshooting without logging sensitive expense notes or auth tokens.

## 15. Implementation sequence and required deliverables

### Milestone 1 — Full-stack foundation and secure database

- Inspect workspace and write `ANTIGRAVITY_BUILD_NOTES.md` before significant changes.
- Initialize/repair monorepo scripts, React + Vite + TypeScript frontend, Express + TypeScript backend, Prisma and PostgreSQL configuration.
- Provide `.env.example`, optional Docker Compose for local PostgreSQL 17, and setup instructions for an installed PostgreSQL 17 instance.
- Define Prisma schema, UUID models, constraints, indexes, initial migration and safe default-category seed/setup.
- Implement one-time account setup, login/logout, password hashing, secure sessions, protected API middleware, validation/error middleware and health endpoint.
- Create responsive app shell, theme tokens, routing and a functional empty dashboard.
- Add money/date utilities and unit tests.

**Gate:** A clean PostgreSQL 17 database can be migrated from scratch; one owner can be created and log in; protected endpoints reject unauthenticated requests; app starts and type-checks.

### Milestone 2 — Core expense lifecycle and API

- Implement create/read/update/delete/duplicate expense services and typed DTOs.
- Implement API pagination, search, sorting, filters and totals.
- Build Add Expense form and Transaction History UI.
- Verify user scoping and category ownership on every read/write.
- Add database constraints, tests for validation, money values, query filters and transaction operations.
- Ensure API commits before the UI reports success.

**Gate:** Add/edit/delete persists through PostgreSQL after reload and works across browsers/devices on the same instance; unauthorized requests cannot read or mutate records.

### Milestone 3 — Dashboard and analytics

- Build period selectors and shared date-range/report services.
- Implement metric cards, trend charts, category/payment breakdowns and recent transactions using live APIs.
- Add analytics comparisons, zero-total handling and empty states.
- Check aggregate query correctness, indexes and timezone boundaries.

**Gate:** Metrics match a controlled PostgreSQL fixture dataset and work around month/year boundaries.

### Milestone 4 — Excel workbook and backups

- Implement backend ExcelJS generation from a consistent PostgreSQL snapshot with all required sheets.
- Add authenticated download endpoint with correct XLSX headers and safe filename.
- Add optional direct-save frontend flow using File System Access API with a download fallback.
- Implement JSON backup, restore/import preview, merge/replace, validation and transactional commit.
- Add status/error UI and export/import audit summaries.
- Test workbook contents, stable IDs, duplicates, invalid rows and round-trip import.

**Gate:** Downloaded workbook opens correctly in Excel/LibreOffice; workbook/dashboard totals reconcile; local file permission failure cannot lose any database record; failed imports roll back fully.

### Milestone 5 — Budgets, recurring templates, settings and complete workflows

- Implement overall monthly and category budgets, progress and in-app threshold warnings.
- Implement recurring templates, due-date views and explicit prefilled expense creation; no automatic transaction generation.
- Implement category add/rename/archive and payment-method defaults.
- Build currency, timezone, date-format, week-start, theme, default form settings and dashboard preferences.
- Implement safe clear-data flow with re-authentication, backup-first guidance and typed confirmation.
- Complete all loading, validation, success, session-expiry, permission and error states.
- Verify every nav link and visible control works; confirm no reminder, scheduler, messaging or push-notification code exists in v1.

**Gate:** Every defined page/workflow works end-to-end, settings persist in PostgreSQL or documented browser-local state as appropriate, and there are no placeholder routes/dead controls.

### Milestone 6 — PWA, polish, testing and deployment

- Add manifest, icons and app-shell caching.
- Add online/offline and API connection status; preserve drafts safely when the API is unavailable.
- Polish desktop/mobile UI, loading skeletons, toasts, error messages, reduced-motion and accessibility.
- Add E2E happy paths for setup/login, add/edit/delete, refresh persistence, export and restore.
- Run lint, typecheck, unit tests, API integration tests, E2E tests if configured, Prisma migration check and production builds.
- Write README with local setup, migrations, environment configuration, deployment, backup/restore, Excel export, and troubleshooting.

**Gate:** Build and tests pass against PostgreSQL 17; migration setup is repeatable; the deployed app uses HTTPS and protected API access. Do not create or claim a live deployment unless credentials/access are actually available.

### Final Antigravity handoff must include

- Implemented frontend and backend source code.
- `README.md` with local setup, PostgreSQL connection, migrations, scripts and deployment instructions.
- `ANTIGRAVITY_BUILD_NOTES.md` listing architecture decisions, tested commands and deviations.
- Prisma schema and committed migrations.
- `.env.example` with placeholders only.
- Tests and commands used to verify the application.
- Clear limitations: reminders are out of scope; saved data requires a reachable backend; offline mode may keep drafts but does not silently commit them; local Excel direct-write varies by browser; hosted database backups depend on the chosen provider/configuration.
- No hard-coded API secrets and no unnecessary messaging/AI services.

## 16. Testing plan and acceptance criteria

### Unit and service tests

1. Invalid amounts (zero, negative, non-integer minor units, non-numeric) are rejected.
2. Valid decimal amounts convert to integer minor units and round-trip without precision drift.
3. Whitespace-only item name is rejected.
4. Date filtering includes first and last selected dates using configured timezone semantics.
5. Daily/monthly totals use correct local calendar boundaries.
6. Zero-spend periods do not produce `NaN` or `Infinity`.
7. Editing retains ID and `createdAt` and updates `updatedAt`.
8. Deletion excludes deleted records from all dashboard/export queries and can be restored if soft delete is supported.
9. Unauthenticated API requests to private endpoints return 401/403 and expose no private records.
10. Every data query/mutation is scoped to the current user.
11. Prisma migrations apply cleanly to a fresh PostgreSQL 17 database.
12. Workbook builder creates all required sheets and columns from fixture records.
13. JSON backup/restore preserves expenses, categories, settings, budgets and recurring templates.
14. Import detects duplicate/conflicting IDs before mutation.
15. Failed import rolls back all database changes.
16. Login is rate-limited; logout invalidates the session; passwords are never returned by APIs.
17. Export and dashboard totals match the same fixture data to the minor unit.

### API integration/E2E tests

1. First-run setup creates exactly one account; a second setup attempt is rejected.
2. User logs in, reloads the app, and keeps an authenticated session according to configured expiry.
3. User adds an expense and sees it after page reload and a new browser session.
4. Dashboard updates after save/edit/delete.
5. User filters transactions and sees the correct count/total for all matched records, not just the current page.
6. User exports a valid `.xlsx` file.
7. A denied local file permission produces download fallback without affecting PostgreSQL records.
8. User downloads JSON and restores/merges it in a test database.
9. User cannot fetch or edit a record by guessing another user's UUID (include an automated ownership test even though v1 is single-user).
10. Theme preference persists appropriately.
11. User creates a budget and sees progress/threshold state update from actual expenses.
12. User creates a recurring template and can create a prefilled expense only after confirmation.
13. Mobile layout has no accidental horizontal overflow on core pages.
14. Keyboard-only navigation reaches and activates all main controls.
15. API-down state preserves form values and does not report a successful save.

### Product acceptance checklist

- [ ] PostgreSQL 17 is the authoritative database and migrations apply from scratch.
- [ ] Frontend code has no database credentials or direct database connection.
- [ ] Login/session protection is implemented; public registration is disabled.
- [ ] No paid API is required for core app behavior.
- [ ] No external messaging, notification or reminder integration is present.
- [ ] An expense can be entered quickly on mobile and the server confirms the save.
- [ ] Saved records appear across devices using the same backend/account.
- [ ] API/database errors never cause a false success state.
- [ ] Workbook can be generated/downloaded from the database and optional local direct-save works where supported.
- [ ] Excel errors cannot cause transaction loss.
- [ ] JSON backup/restore works end-to-end and import failures roll back.
- [ ] PWA shell reopens offline after first load; unsaved drafts are clearly labeled.
- [ ] Empty states and errors are polished and useful.
- [ ] Type-check, tests, migrations and production build pass.

## 17. Development and deployment decision

### Local development

Use PostgreSQL 17 locally. If already installed, create a dedicated database and least-privilege application user; otherwise, provide an optional `docker-compose.yml` pinned to a PostgreSQL 17 image. Do not use the `postgres` superuser as the application's runtime user. Keep development data separate from production data.

Suggested setup flow:
1. Install the documented Node.js LTS version and PostgreSQL 17.
2. Create database `expense_tracker` and a least-privilege role `expense_app` with a strong local password.
3. Copy `.env.example` to `.env` and set `DATABASE_URL`, `SESSION_SECRET`, `WEB_ORIGIN`, and first-user setup values.
4. Install dependencies.
5. Run Prisma generation and migrations.
6. Create the first owner through the setup command/page.
7. Start web + API development servers.
8. Confirm `/api/health` returns a non-sensitive status and the UI can create/read an expense.

Include example PowerShell commands in README because the primary development environment may be Windows. Never publish localhost database ports to the internet.

### Production deployment

A full-stack app now needs a frontend host, an API runtime and a PostgreSQL database. These may be separate services or one host. Prefer a deployment topology that supports HTTPS, private DB networking, persistent PostgreSQL storage, environment secrets, migrations and backups. A static-only host such as Cloudflare Pages cannot host the Express API or PostgreSQL by itself.

For a cost-conscious deployment, investigate a compatible free/low-cost Node hosting tier and managed PostgreSQL provider that supports PostgreSQL 17. Verify current free-tier limits, sleep policies, storage/compute caps, backup retention and whether major version 17 is actually available before committing to a provider. Do not promise a forever-free deployment or automatic backups based only on a free-plan label. If an appropriate free tier is unavailable, run the app locally or select an explicit paid host only with the user's approval.

Deployment requirements:
- HTTPS for frontend and API.
- Use same-origin `/api` routing where possible; otherwise set exact trusted CORS origins and cookie settings.
- Database not publicly exposed; restrict network access.
- Production secret management, not committed `.env` files.
- Run `prisma migrate deploy` as a controlled release step.
- Confirm session cookie settings and proxy trust configuration.
- Configure database backups and verify restore procedures.
- Confirm health checks do not reveal secrets or database details.
- Confirm login, expense CRUD, dashboard aggregates, Excel export, JSON restore, mobile layout and direct route refresh in production.
- Do not put real expenses, database dumps, workbooks or JSON backups in Git.

### API endpoint baseline

Implement a consistent versioned or prefix-based API. At minimum:

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/api/health` | Basic health status, no secrets |
| `GET` | `/api/auth/setup-status` | Tell UI whether one-time setup is still available |
| `POST` | `/api/auth/setup` | Create first account only if none exists |
| `POST` | `/api/auth/login` | Authenticate and create session |
| `POST` | `/api/auth/logout` | Revoke session |
| `GET` | `/api/auth/me` | Current user/session status |
| `GET` | `/api/expenses` | Filtered/paginated expenses and filtered totals |
| `POST` | `/api/expenses` | Create expense |
| `GET` | `/api/expenses/:id` | Retrieve owned expense |
| `PATCH` | `/api/expenses/:id` | Update owned expense |
| `DELETE` | `/api/expenses/:id` | Soft-delete/restore-policy mutation |
| `GET/POST/PATCH` | `/api/categories` and `/api/categories/:id` | Category management |
| `GET/POST/PUT/DELETE` | `/api/budgets` and `/api/budgets/:id` | Budget management |
| `GET/POST/PATCH/DELETE` | `/api/recurring` and `/api/recurring/:id` | Template management |
| `GET` | `/api/analytics/summary` | Dashboard KPI summary |
| `GET` | `/api/analytics/trends` | Trend/chart data |
| `GET` | `/api/exports/expenses.xlsx` | Generate and download `ExpenseTracker.xlsx` |
| `GET` | `/api/exports/backup.json` | Download JSON backup |
| `POST` | `/api/imports/preview` | Validate/preview import without mutation |
| `POST` | `/api/imports/commit` | Commit previously previewed/revalidated import |
| `GET/PATCH` | `/api/settings` | Read/update current user's preferences |

Exact paths may vary if documented, but equivalent functionality, authentication, validation, pagination and tests are required. Keep API errors consistent and never expose stack traces to production clients.

---

## 18. README requirements

The generated `README.md` must include:

- Project overview and screenshots generated from the real working app, if available.
- Architecture diagram: React frontend → Express API → PostgreSQL 17; Excel/JSON exports generated from the database.
- Stack and prerequisites, including compatible Node.js and PostgreSQL 17 versions.
- Windows PowerShell local setup commands and optional Docker Compose setup.
- `.env.example` variable explanations; clearly state never to commit `.env`.
- Commands for install, frontend/backend dev, lint, typecheck, tests, build and Prisma migration/seed workflow.
- First-owner account setup, login and password/session security notes.
- How PostgreSQL is the source of truth and how records sync across devices.
- How to download the latest `ExpenseTracker.xlsx`, save/update a local master workbook where supported, and use download fallback.
- JSON backup/restore and XLSX import validation steps.
- How to back up PostgreSQL with `pg_dump`, restore with `pg_restore`, and test recovery.
- PWA/offline behavior: app shell can be cached; the API must be reachable to commit saved expenses; unsaved drafts are not database records.
- Deployment steps for a full-stack app and reminder that a static-only host does not run the API/database.
- Explicit statement that reminders and messaging integrations are deferred and not included in v1.
- Troubleshooting for connection refused, bad `DATABASE_URL`, failed migrations, login/session cookies, Excel download, and import errors.

## 19. Technical references

Recheck current documentation during implementation. Version-specific source for the database choice:

1. **PostgreSQL — Versioning Policy.** Lists supported major versions and their expected final-release dates. PostgreSQL 17 is supported through 8 November 2029: https://www.postgresql.org/support/versioning/
2. **PostgreSQL 17 Documentation.** https://www.postgresql.org/docs/17/
3. **PostgreSQL 17.12 release notes.** The PostgreSQL project listed 17.12 on 12 November 2026 as the 17.x maintenance release available at the time this document was prepared: https://www.postgresql.org/docs/release/17.12/
4. **Prisma documentation.** Use its official guides for PostgreSQL connector setup, schema modelling and migrations: https://www.prisma.io/docs/
5. **Express documentation.** Use maintained official guides for middleware, production security and deployment: https://expressjs.com/
6. **MDN — File System API / `showOpenFilePicker()`.** Browser file access is permission-based and not uniformly supported: https://developer.mozilla.org/en-US/docs/Web/API/Window/showOpenFilePicker
7. **MDN — Progressive Web Apps.** PWA app-shell/offline concepts: https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps
8. **ExcelJS documentation/repository.** Use the maintained project documentation for workbook generation and parsing: https://github.com/exceljs/exceljs

