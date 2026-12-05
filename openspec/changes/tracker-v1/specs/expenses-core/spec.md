# Spec: Core Expenses (`expenses-core`)

## ADDED Requirements

### Requirement: Authoritative PostgreSQL Expense Persistence & Exact Money Storage
The system SHALL persist expenses in PostgreSQL 17 using `BIGINT` minor units (`amount_minor > 0`), `DATE` (`YYYY-MM-DD`) calendar dates, and Zod validation, and SHALL confirm saves only after database commit.

#### Scenario: Valid expense creation commits to PostgreSQL
- **WHEN** the authenticated user submits a valid expense (`expenseDate`, trimmed non-empty `itemName` <= 160 chars, `amountMinor > 0`, owned `categoryId`, allowlisted `paymentMethod`, and optional `merchant`, `quantity > 0`, `unitPriceMinor > 0`, `notes`, `tags`)
- **THEN** the backend creates the `Expense` with a UUID primary key and `createdAt`/`updatedAt` timestamps in PostgreSQL and returns HTTP `201` with the saved `ExpenseDto`
- **AND** only then does the UI display `Expense saved to PostgreSQL`

#### Scenario: Invalid amount or whitespace-only item name is rejected
- **WHEN** a client submits `amountMinor <= 0`, a non-safe-integer amount, or whitespace-only `itemName`
- **THEN** the API rejects the payload with HTTP `400` (`VALIDATION_ERROR`) and field-level error details without mutating PostgreSQL

#### Scenario: Quantity and unit price do not silently overwrite total
- **WHEN** a user enters both `quantity` and `unitPriceMinor` in the expense form
- **THEN** the UI shows the calculated total and asks the user whether to update `amountMinor`, storing the user-confirmed `amountMinor` as the canonical total paid

### Requirement: Edit, Duplicate, Soft-Delete & Undo Restore
The system SHALL support updating owned expenses, duplicating fields into a new unsubmitted draft dated today, and soft-deleting with short-lived Undo restoration.

#### Scenario: Editing preserves identity and creation timestamp
- **WHEN** the user updates an owned expense via `PATCH /api/expenses/:id`
- **THEN** PostgreSQL updates `updatedAt` and modified fields while preserving `id` and `createdAt`

#### Scenario: Cross-user or foreign category ownership is denied
- **WHEN** an authenticated request references an `expenseId` or `categoryId` not owned by `req.auth.userId`
- **THEN** the backend rejects the request with HTTP `404` or `400`/`403` and exposes no foreign record data

#### Scenario: Soft delete excludes record and supports Undo restore
- **WHEN** the user deletes an expense via `DELETE /api/expenses/:id`
- **THEN** the backend sets `deleted_at` in PostgreSQL so all list, total, budget, analytics, and export queries exclude it
- **AND** if the user clicks Undo within the toast window, `POST /api/expenses/:id/restore` clears `deleted_at` and restores the expense

#### Scenario: Duplicate opens draft with today's date
- **WHEN** the user triggers Duplicate on an existing expense
- **THEN** the UI opens the expense form prefilled with item, amount, category, payment method, merchant, quantity, notes, and tags, with `expenseDate` set to today in the configured timezone, and does not save until submitted

### Requirement: Server-Side Search, Filtering, Sorting, Pagination & Filtered Totals
The system SHALL evaluate search, filters, sorting, pagination, and total sums across the entire matching PostgreSQL result set.

#### Scenario: Filtered transaction query returns server-wide totals
- **WHEN** the user queries `GET /api/expenses` with `q` (matching item, merchant, note, or tag), `from`/`to`, `categoryId`, `paymentMethod`, `minMinor`/`maxMinor`, `sortBy`, `sortDir`, `page`, and `pageSize`
- **THEN** the API returns the requested page of `ExpenseDto` items using a deterministic sort tie-breaker (`id` / `createdAt`) alongside `filteredTotalMinor` and `filteredCount` computed over all matching non-deleted rows, not just the current page
