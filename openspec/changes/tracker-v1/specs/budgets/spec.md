# Spec: Budgets (`budgets`)

## ADDED Requirements

### Requirement: Monthly Overall and Category Budgets
The system SHALL support one overall monthly budget (`categoryId = null`) and per-category monthly budgets per `(userId, month)`, tracked against actual non-deleted expenses in the user's configured timezone.

#### Scenario: Upserting overall and category budgets enforces PostgreSQL uniqueness
- **WHEN** the user creates or updates an overall monthly budget (`categoryId: null`) or category budget via `PUT /api/budgets`
- **THEN** PostgreSQL partial unique indexes enforce at most one overall budget and one budget per category per `(userId, month)` with `limitMinor > 0`

#### Scenario: Budget progress evaluates configurable in-app thresholds
- **WHEN** `GET /api/budgets?month=YYYY-MM` is requested
- **THEN** the API computes `spentMinor`, `remainingMinor`, `percentUsed`, and `status` (`ok`, `warning`, `critical`, `exceeded`) using the user's configured warning/critical percentages (defaults `75%` and `90%`)
- **AND** the UI displays non-color status badges (icon + label + percentage) alongside progress bars without sending any external notifications
