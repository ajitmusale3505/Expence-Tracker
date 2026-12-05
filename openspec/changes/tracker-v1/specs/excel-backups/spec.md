# Spec: Excel Workbook & Backup/Restore (`excel-backups`)

## ADDED Requirements

### Requirement: Canonical `ExpenseTracker.xlsx` Snapshot Export
The system SHALL generate `ExpenseTracker.xlsx` from a consistent PostgreSQL snapshot using ExcelJS with all six required worksheets (`Transactions`, `Monthly Summary`, `Category Summary`, `Payment Methods`, `Budgets`, `App Metadata`) reconciling to the minor unit with Dashboard totals.

#### Scenario: Authenticated Excel export streams complete workbook
- **WHEN** the authenticated user requests `GET /api/exports/expenses.xlsx`
- **THEN** the backend reads non-deleted expenses, categories, budgets, and settings inside a snapshot transaction, builds all 6 sheets with proper Excel dates, numeric currency formatting, frozen header row, and autofilter on `Transactions`, and streams the `.xlsx` only after generation succeeds

#### Scenario: Local File System Access API write failure never loses DB data
- **WHEN** the user saves to a connected local workbook in a supported browser and permission is revoked (`NotAllowedError`) or writing fails
- **THEN** PostgreSQL records remain intact, the UI shows `Reconnect your Excel file or download a fresh copy`, and universal download fallback remains available

### Requirement: JSON Snapshot Backup & Transactional Import/Restore
The system SHALL provide a secret-free JSON backup download and a preview-then-commit transactional restore/import workflow for `.json` backups and app-generated `.xlsx` files.

#### Scenario: Preview detects duplicates and conflicts without mutation
- **WHEN** the user uploads a `.json` or `.xlsx` file to `POST /api/imports/preview`
- **THEN** the backend validates schema version, file size, amounts, dates, and category mappings without mutating PostgreSQL and returns counts and details for `new`, `duplicate`, `conflicting`, and `invalid` rows

#### Scenario: Replace restore requires password re-authentication
- **WHEN** the user submits `POST /api/imports/commit` with `mode: 'replace'`
- **THEN** the backend requires valid password re-authentication, remaps all imported records to `req.auth.userId`, and commits inside one PostgreSQL transaction

#### Scenario: Invalid row rolls back entire import
- **WHEN** any validation or database constraint check fails during `POST /api/imports/commit`
- **THEN** PostgreSQL rolls back the entire transaction so no partial records are written
