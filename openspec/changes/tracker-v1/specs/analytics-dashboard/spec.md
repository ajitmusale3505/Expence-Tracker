# Spec: Dashboard & Analytics (`analytics-dashboard`)

## ADDED Requirements

### Requirement: Single Shared Timezone-Aware Reporting Service
The system SHALL compute all Dashboard and Analytics metrics from committed, non-deleted PostgreSQL records using `UserSettings.timezone` and inclusive local calendar date boundaries.

#### Scenario: Dashboard summary computes accurate period metrics
- **WHEN** the client requests `GET /api/analytics/summary` for `today`, `7d`, `this_month`, `last_month`, or `custom` (`from`/`to`)
- **THEN** the backend computes `todayTotalMinor`, `monthTotalMinor`, `periodTotalMinor`, `averagePerElapsedDayMinor` (`sum / elapsed calendar days in range`, excluding future dates), `budgetRemainingMinor` (if configured), category breakdown, payment-method breakdown, highest-spending day, and top merchants from PostgreSQL

#### Scenario: Zero-spend and zero-baseline periods avoid NaN and Infinity
- **WHEN** the selected period or previous comparison period has `0` total spend
- **THEN** category/payment shares and period-over-period comparisons return safe `0` or `null` percentage deltas rather than `NaN` or `Infinity`, and the UI renders an explicit empty/zero-baseline state

#### Scenario: Analytics trends return zero-filled calendar series
- **WHEN** the client requests `GET /api/analytics/trends`
- **THEN** the API returns daily totals across every calendar day in the selected period and monthly totals for the last 6 or 12 months in exact minor units
