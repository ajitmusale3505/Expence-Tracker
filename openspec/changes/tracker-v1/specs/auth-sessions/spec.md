# Spec: Auth & Sessions (`auth-sessions`)

## ADDED Requirements

### Requirement: One-Time Owner Account Setup
The system SHALL allow creating the single owner account only when zero `User` records exist in PostgreSQL, and SHALL disable public registration permanently.

#### Scenario: First-run setup succeeds when no user exists
- **WHEN** `GET /api/auth/setup-status` is called on a clean database with zero users
- **THEN** the API returns `{ setupAvailable: true }`
- **AND** `POST /api/auth/setup` with valid email, display name, and password hashes the password with Argon2id, creates the `User`, seeds the 14 default `Category` rows and `UserSettings` inside a single PostgreSQL transaction, and establishes an authenticated session

#### Scenario: Second setup attempt is rejected
- **WHEN** a `User` already exists and a client calls `GET /api/auth/setup-status` or `POST /api/auth/setup`
- **THEN** `setup-status` returns `{ setupAvailable: false }`
- **AND** `POST /api/auth/setup` returns HTTP `409` without modifying any record

### Requirement: Server-Side Session Authentication & Cookie Security
The system SHALL authenticate the user via server-side PostgreSQL sessions referenced by an `HttpOnly` cookie and SHALL reject unauthenticated requests to protected APIs.

#### Scenario: Unauthenticated request to private endpoint
- **WHEN** a client requests any protected `/api/*` endpoint without a valid, non-expired, non-revoked session cookie
- **THEN** the API returns HTTP `401` with `{ error: { code: "UNAUTHENTICATED", ... } }` and exposes no user records

#### Scenario: Successful login persists across page reload
- **WHEN** the owner submits valid credentials to `POST /api/auth/login`
- **THEN** the server stores `SHA-256(token)` and a `csrf_secret` in `sessions`, sets an `HttpOnly`, `SameSite=Lax` (and `Secure` in production) cookie, and never returns `passwordHash` or raw session secrets
- **AND** subsequent `GET /api/auth/me` calls after browser reload restore the authenticated session until expiry or logout

#### Scenario: Logout and password change revoke sessions
- **WHEN** the user calls `POST /api/auth/logout` or completes `POST /api/auth/change-password`
- **THEN** the server revokes the session(s) in PostgreSQL and clears the session cookie

### Requirement: CSRF Protection & Brute-Force Rate Limiting
The system SHALL protect state-changing authenticated endpoints against CSRF and SHALL rate-limit authentication and destructive endpoints.

#### Scenario: State-changing request without valid CSRF token or trusted origin
- **WHEN** an authenticated `POST`, `PATCH`, `PUT`, or `DELETE` request omits or sends an invalid `X-CSRF-Token` or untrusted `Origin`
- **THEN** the API rejects the request with HTTP `403` (`CSRF_INVALID`)

#### Scenario: Repeated failed login attempts
- **WHEN** a client exceeds the configured login attempt threshold
- **THEN** the API returns HTTP `429` (`RATE_LIMITED`) and logs a redacted `LOGIN_FAILED` audit event without logging the attempted password
