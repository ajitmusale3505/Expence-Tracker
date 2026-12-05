# Backup & Recovery Guide — Tracker

PostgreSQL 17 is the single authoritative database for **Tracker**. Never treat `ExpenseTracker.xlsx` or browser IndexedDB drafts as a replacement for PostgreSQL backups.

## 1. JSON Snapshot Backup & Validated Restore (In-App)

1. Navigate to **Reports & Excel** (`/reports`).
2. Click **Download JSON backup** (`GET /api/exports/backup.json`).
   - Produces `ExpenseTracker-backup-YYYY-MM-DD.json` from a `RepeatableRead` PostgreSQL snapshot.
   - Contains settings, categories, non-deleted expenses, budgets, and recurring templates.
   - Never contains password hashes, session tokens, or CSRF secrets.
3. Keep backups encrypted/private (files matching `ExpenseTracker-backup-*.json` and `*.xlsx` are gitignored).

### Restoring from JSON or `ExpenseTracker.xlsx`

1. On `/reports`, select a `.json` backup or `.xlsx` workbook under **Import JSON backup or ExpenseTracker.xlsx**.
2. Review the dry-run preview (`Total`, `New`, `Duplicates`, `Conflicts`, `Invalid` rows).
   - Commits are blocked if any row fails validation.
3. Choose import mode:
   - **Merge by Expense ID (`merge`):** Inserts missing expenses/categories; choose `Skip` or `Overwrite` for conflicting IDs.
   - **Replace all current data (`replace`, JSON only):** Requires entering your account password. Clears existing user expenses, budgets, recurring templates, and custom categories and restores the snapshot inside a single atomic PostgreSQL transaction. Any error rolls back the entire restore.

## 2. Canonical Workbook (`ExpenseTracker.xlsx`)

Generated on demand (`GET /api/exports/expenses.xlsx`) with six sheets:

1. `Transactions` — active (non-deleted) expenses with frozen header, autofilter, Excel dates, and currency formatting.
2. `Monthly Summary` — monthly spend, elapsed calendar days, daily average, transaction count, and highest single expense.
3. `Category Summary` — spend totals and percentage shares by category.
4. `Payment Methods` — spend totals and percentage shares by payment method.
5. `Budgets` — configured monthly overall/category limits, actual spend, remaining balance, and status.
6. `App Metadata` — schema version, app version, currency, timezone, and authoritative-source notice.

If the browser File System Access API is unsupported (e.g., Firefox/Safari/mobile) or permission is denied, the app operates cleanly in **Download-only mode** (`Download latest Excel`).

## 3. PostgreSQL 17 Physical / Logical Backups (`pg_dump` / `pg_restore`)

Use the PostgreSQL 17 binaries explicitly on Windows so `PATH` does not invoke PostgreSQL 18:

### Create compressed custom-format backup

```powershell
$pgDump = "C:\Program Files\PostgreSQL\17\bin\pg_dump.exe"
$backupFile = "tracker-pg17-$(Get-Date -Format 'yyyyMMdd-HHmm').dump"
& $pgDump -h localhost -p 5432 -U expense_app -Fc -d expense_tracker -f $backupFile
```

### Restore into a clean database

```powershell
$psql = "C:\Program Files\PostgreSQL\17\bin\psql.exe"
$pgRestore = "C:\Program Files\PostgreSQL\17\bin\pg_restore.exe"

& $psql -h localhost -p 5432 -U postgres -c "DROP DATABASE IF EXISTS expense_tracker_restore;"
& $psql -h localhost -p 5432 -U postgres -c "CREATE DATABASE expense_tracker_restore OWNER expense_app;"
& $pgRestore -h localhost -p 5432 -U expense_app -d expense_tracker_restore --no-owner --role=expense_app $backupFile
```

After restoring, verify schema status with `npx prisma migrate status --schema=prisma/schema.prisma`.
