# Spec: Categories & Payment Methods (`categories-payments`)

## ADDED Requirements

### Requirement: Default Seeded Categories & Per-User Lifecycle
The system SHALL seed the 14 default categories for the owner account and allow creating, renaming, and archiving categories while preventing hard deletion of referenced categories.

#### Scenario: Initial setup seeds default categories idempotently
- **WHEN** the initial account setup or `npm run db:seed` runs
- **THEN** the 14 default categories (`Food & groceries`, `Transport`, `Shopping`, `Bills & utilities`, `Rent & housing`, `Health`, `Education`, `Entertainment`, `Personal care`, `Travel`, `Gifts & donations`, `Subscriptions`, `Household`, `Other`) are created once per user without duplicates on re-run

#### Scenario: Normalized duplicate category name is rejected
- **WHEN** the user creates or renames a category to a name whose trimmed lowercase value already exists for that user
- **THEN** the API returns HTTP `409` (`CONFLICT`)

#### Scenario: Archiving preserves historical expense integrity
- **WHEN** a user archives a category via `PATCH /api/categories/:id` (`isArchived: true`)
- **THEN** existing expenses and budgets retain their `categoryId` relationship and display the category name historically, while new-expense selectors hide archived categories by default

### Requirement: Allowlisted Payment Methods
The system SHALL constrain expense and template `paymentMethod` values to the allowlisted options (`UPI`, `Cash`, `Debit card`, `Credit card`, `Net banking`, `Wallet`, `Bank transfer`, `Other`).

#### Scenario: Unsupported payment method is rejected
- **WHEN** a client submits a `paymentMethod` outside the allowlist
- **THEN** both Zod validation and the PostgreSQL enum constraint reject the write with HTTP `400`
