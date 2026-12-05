# Spec: Settings, Clear Data & PWA (`settings-pwa`)

## ADDED Requirements

### Requirement: Persistent User Preferences & Safe Clear All Data
The system SHALL persist account preferences in `UserSettings` (`currency`, `timezone`, `weekStart`, `dateFormat`, `theme`, `defaultCategoryId`, `defaultPaymentMethod`, `defaultDashboardRange`, budget thresholds) and protect `Clear all data` behind re-authentication and typed confirmation.

#### Scenario: Updating settings persists across devices
- **WHEN** the user updates preferences via `PATCH /api/settings`
- **THEN** PostgreSQL persists the changes and subsequent sessions on any device load those preferences

#### Scenario: Clear all data deletes only owned application data safely
- **WHEN** the user requests `POST /api/settings/clear-data`
- **THEN** the backend requires password re-authentication and `confirmation === "DELETE"`, deletes the authenticated user's expenses, budgets, recurring templates, and custom non-default categories inside a single PostgreSQL transaction, logs `CLEAR_DATA` in `audit_events`, and preserves the `User` account

### Requirement: PWA App-Shell Caching & Honest Offline Draft Behavior
The system SHALL provide PWA installability and app-shell caching while clearly distinguishing local unsaved drafts from PostgreSQL-committed records.

#### Scenario: API unreachable preserves unsaved form draft honestly
- **WHEN** the user submits an expense while offline or when the API is unavailable
- **THEN** the UI does NOT display `Expense saved`, preserves form inputs in IndexedDB labeled `Draft — not saved to PostgreSQL`, displays an API-connection banner, and provides a Retry action
