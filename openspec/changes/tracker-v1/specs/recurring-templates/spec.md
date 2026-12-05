# Spec: Recurring Templates (`recurring-templates`)

## ADDED Requirements

### Requirement: Recurring Templates as Explicit Entry Helpers Only
The system SHALL allow managing recurring expense templates (`weekly`, `monthly`, `yearly`) and SHALL create actual expenses only when the user opens a prefilled form and explicitly saves it.

#### Scenario: Template management and due-status classification
- **WHEN** the user views `/recurring` (`GET /api/recurring`)
- **THEN** active templates are classified by `nextDueDate` relative to today in the user's timezone (`overdue`, `due_today`, `upcoming`), with zero background job or silent expense generation

#### Scenario: Add as expense prefills form without auto-saving
- **WHEN** the user clicks `Add as expense` on a template
- **THEN** the app opens `ExpenseForm` prefilled with `title`, `suggestedAmountMinor`, `categoryId`, `paymentMethod`, `merchant`, `notes`, `source: 'recurring-template'`, and today's date
- **AND** only after the user explicitly clicks Save and PostgreSQL commits the expense does the transaction exist (optionally advancing `nextDueDate` when the user leaves the `"Advance next due date"` option checked)
