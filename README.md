# Tracker — Personal Expense Management Web Application

Tracker is a full-stack personal expense management application and installable PWA backed by **PostgreSQL 17** as the authoritative source of truth.

## Tech Stack

- **Frontend:** React 18, Vite 6, TypeScript, React Router, TanStack Query, Recharts, Lucide React, Dexie (local unsaved drafts & File System Access handle cache only), `vite-plugin-pwa`, custom CSS design tokens (light/dark themes)
- **Backend:** Node.js, Express, TypeScript, Zod validation, Argon2id password hashing, `HttpOnly` cookie sessions with CSRF double-submit & origin checks, rate limiting, Pino structured logging
- **Database & ORM:** PostgreSQL 17 + Prisma ORM (`BIGINT` minor units, `DATE` calendar dates)
- **Excel & Backups:** ExcelJS 6-sheet `ExpenseTracker.xlsx` generation + validated JSON/XLSX import preview & transactional commit
- **Testing:** Vitest (unit, React component, Supertest + PostgreSQL 17 integration) & Playwright (end-to-end)

## Repository Structure

```text
tracker/
├─ apps/
│  ├─ api/                 # Express REST API, services, repositories, Supertest integration tests
│  └─ web/                 # React + Vite PWA, pages, components, Dexie draft cache, Vitest tests
├─ packages/
│  └─ shared/              # Shared TypeScript DTOs, Zod schemas, enums, money & timezone helpers
├─ prisma/
│  ├─ schema.prisma        # PostgreSQL 17 Prisma schema
│  ├─ migrations/          # Checked-in SQL migrations with CHECK constraints & partial indexes
│  └─ seed.ts              # Idempotent seed (default categories/settings; optional CLI owner setup)
├─ e2e/                    # Playwright end-to-end tests
├─ docs/                   # Backup & recovery guide
├─ docker-compose.yml      # Optional containerized PostgreSQL 17 alternative
└─ .env.example            # Environment variable template (never commit .env)
```

## Windows PowerShell Setup (PostgreSQL 17 Explicit)

> **Important:** If multiple PostgreSQL versions are installed on Windows (e.g., PG 16, 17, 18), `psql` on `PATH` may point to another version. Always invoke PostgreSQL 17 binaries explicitly at `C:\Program Files\PostgreSQL\17\bin`.

### 1. Verify PostgreSQL 17 is running

```powershell
Get-Service -Name "*postgres*" | Format-Table Name, Status, StartType
& "C:\Program Files\PostgreSQL\17\bin\psql.exe" --version
& "C:\Program Files\PostgreSQL\17\bin\pg_isready.exe" -h localhost -p 5432
```

### 2. Create the least-privilege role & databases (`expense_tracker` and `expense_tracker_test`)

```powershell
$psql = "C:\Program Files\PostgreSQL\17\bin\psql.exe"
& $psql -h localhost -p 5432 -U postgres -c "CREATE ROLE expense_app WITH LOGIN PASSWORD 'replace_with_local_password';"
& $psql -h localhost -p 5432 -U postgres -c "CREATE DATABASE expense_tracker OWNER expense_app;"
& $psql -h localhost -p 5432 -U postgres -c "CREATE DATABASE expense_tracker_test OWNER expense_app;"
```

*(Optional Docker alternative: `docker compose up -d` starts `postgres:17-alpine` on port `5432`.)*

### 3. Configure `.env`

Copy `.env.example` to `.env` and fill in your local PostgreSQL password and a long random `SESSION_SECRET` (32+ characters). Keep `.env` untracked.

```powershell
Copy-Item .env.example .env
```

### 4. Install dependencies, generate Prisma client, migrate, and seed

```powershell
npm install
npm run db:generate
npm run build --workspace=@tracker/shared
npm run db:deploy
npm run db:seed
```

To also apply migrations to the isolated test database (`TEST_DATABASE_URL`):

```powershell
$testUrl = (Get-Content .env | Where-Object { $_ -match '^TEST_DATABASE_URL=' }) -replace '^TEST_DATABASE_URL=',''
$env:DATABASE_URL = $testUrl
npx prisma migrate deploy --schema=prisma/schema.prisma
```

## Running the Application

```powershell
# Start Express API (:4000) and Vite Web App (:5173, proxying /api -> :4000)
npm run dev
```

Open `http://localhost:5173`. On first launch with an empty `users` table, you will be routed to `/setup` to create the single owner account. Public registration is permanently locked afterwards.

## Quality & Verification Commands

```powershell
npm run lint         # ESLint across shared, api, web
npm run typecheck    # Strict TypeScript check across all workspaces
npm run build        # Build @tracker/shared, @tracker/api, and @tracker/web (with PWA assets)
npm test             # Run Vitest unit, component, and PostgreSQL integration tests
npm run test:e2e     # Run Playwright Chromium end-to-end suite against *_test database
```

## Excel (`ExpenseTracker.xlsx`), Backups & Offline PWA Behavior

- **Authoritative Source of Truth:** Committed expenses, budgets, recurring templates, categories, settings, and sessions live solely in **PostgreSQL 17**.
- **`ExpenseTracker.xlsx`:** Generated deterministically on demand from a consistent `RepeatableRead` PostgreSQL snapshot containing 6 sheets (`Transactions`, `Monthly Summary`, `Category Summary`, `Payment Methods`, `Budgets`, `App Metadata`).
  - Chromium desktop browsers over HTTPS / `localhost` can optionally bind a local file via the browser File System Access API (stored locally in IndexedDB). All browsers support standard `Download latest Excel`.
- **PWA & Drafts:** `vite-plugin-pwa` caches the static app shell only. Unsaved form entries created while the API/database is unreachable are kept in local IndexedDB clearly labeled `Draft — not saved to PostgreSQL` until explicitly retried and confirmed by PostgreSQL.
- **See [docs/BACKUP_AND_RECOVERY.md](./docs/BACKUP_AND_RECOVERY.md)** for full backup, restore, and `pg_dump` / `pg_restore` recovery steps.

## Production & HTTPS Deployment Notes

- Set `NODE_ENV=production` and `WEB_ORIGIN=https://your-domain.example`.
- Serve behind HTTPS reverse proxy (`app.set('trust proxy', 1)` is enabled in production so `Secure` session cookies and rate limiting work properly).
- Run `npm run db:deploy` during deployment before starting the Node API server.
- Regularly archive PostgreSQL `pg_dump` backups alongside downloaded JSON backups (see `docs/BACKUP_AND_RECOVERY.md`).

## Troubleshooting

- **`psql` connects to PostgreSQL 18 instead of 17:** Always invoke `C:\Program Files\PostgreSQL\17\bin\psql.exe` explicitly and check port `5432` in `C:\Program Files\PostgreSQL\17\data\postgresql.conf`.
- **Integration/E2E tests refuse to truncate DB:** `resetDatabase` checks `SELECT current_database()` and aborts unless the database name ends with `_test`. Verify `TEST_DATABASE_URL` in `.env` points to `expense_tracker_test`.
- **Local Excel write fails or says `Reconnect your Excel file`:** Browser file permissions reset across restarts or file moves; click **Reconnect local Excel file** on `/reports` or use **Download latest Excel**.
