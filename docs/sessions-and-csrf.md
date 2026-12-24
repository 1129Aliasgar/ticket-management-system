# Sessions, Cookies, and CSRF

Authentication uses opaque server-side sessions stored in Redis. The browser receives only a random session ID in an HttpOnly cookie; no JWT, access token, or refresh token is issued.

## Redis session model

| Key | Type | Value / expiry |
| --- | --- | --- |
| `resolve:session:{sessionId}` | String (JSON) | `{ userId, organizationId, csrfToken, createdAt, lastUsedAt, expiresAt }`; `EX SESSION_TTL_SECONDS` |
| `resolve:user-sessions:{userId}` | Set | Session IDs owned by the user; expiry refreshed to `2 × SESSION_TTL_SECONDS` on create/rotate |

- `sessionId` is a UUID v4.
- `csrfToken` is 32 random bytes encoded as 64 hex characters.
- `organizationId` is the active organization stored in the session, or `null` when no organization is selected.
- `SESSION_TTL_SECONDS` defaults to `604800` (7 days) and is validated between `60` and `2592000` seconds.
- On every authenticated request, `AuthGuard` loads the session, verifies the user exists and is active, and calls `touch()` to update `lastUsedAt` / `expiresAt` and refresh the Redis TTL (sliding expiration). Sessions for missing/inactive users are destroyed.

## Cookie

`SessionService` serializes the cookie manually:

- Name: `SESSION_COOKIE_NAME` (default `resolve_sid`)
- `Path=/`
- `HttpOnly`
- `SameSite` from `COOKIE_SAME_SITE`: `lax` (default), `strict`, or `none`
- `Max-Age=<SESSION_TTL_SECONDS>`
- `Secure` when `COOKIE_SECURE=true`; when the env var is unset, it defaults to `true` in production and `false` otherwise
- No `Domain` attribute is set, so the cookie is host-only.

Logout, revoking the current session, revoking all sessions, and login rotation clear the cookie with `Max-Age=0`.

## Session lifecycle

### Register

`POST /api/v1/auth/register` creates an active user with an Argon2id password hash. It does **not** create a session or set a cookie.

### Login

`POST /api/v1/auth/login`:

1. Looks up the email with password hash selected. For an unknown email it verifies against a dummy Argon2id hash so timing behavior is similar to a wrong password.
2. Verifies the password and requires `isActive`; all failure cases return the same generic `401 Invalid email or password`.
3. Rehashes the password if Argon2 parameters need updating.
4. Destroys any session identified by an existing valid session cookie.
5. Updates `lastLoginAt`.
6. Creates a new session (new UUID, new CSRF token) with `organizationId: null`, stores it in Redis, and sets the cookie.
7. Returns `{ user, activeOrganizationId: null, csrfToken }`.

### Logout

`POST /api/v1/auth/logout` deletes the current session key and removes its ID from the user's session set, then clears the cookie. Other sessions for the user remain valid.

### Listing and revoking sessions

- `GET /api/v1/sessions` reads `resolve:user-sessions:{userId}`, pipelines `GET` for each session, removes stale IDs from the set, and returns active sessions sorted by `createdAt` descending: `{ id, current, activeOrganizationId, createdAt, lastUsedAt, expiresAt }`.
- `DELETE /api/v1/sessions/:id` revokes a session only when it belongs to the authenticated user. Invalid IDs or sessions owned by another user return `404`. Revoking the current session also clears the cookie.
- `DELETE /api/v1/sessions` revokes every session for the authenticated user (including the current one) and clears the cookie, returning the revoked count.

### Password change

`PATCH /api/v1/auth/change-password`:

1. Requires the current password.
2. Rejects a new password equal to the current one.
3. Stores a new Argon2id hash and updates `passwordChangedAt`.
4. Rotates the current session: generates a new session UUID and CSRF token, preserves the active organization, writes the new key, updates the user session set, and deletes the old key/cookie value.
5. Revokes every other session for that user.
6. Sets the new session cookie and returns the new `csrfToken`.

### Active organization and membership cleanup

- `POST /api/v1/organizations/:id/switch` stores the chosen organization ID in the current session after verifying active membership and an active organization.
- Removing/deactivating a member clears that organization from all of the removed user's sessions that have it active (`organizationId: null`) while preserving remaining session TTL. Expired sessions encountered during this scan are deleted.
- Deactivating an organization does not delete sessions; tenant routes reject requests with `403 Organization is inactive` until an owner reactivates it.
- Role changes are resolved from the live membership on every tenant request, so no session refresh is required.

## CSRF protection

`CsrfGuard` is a global guard running after throttling and before authentication on every route.

### Safe methods

`GET`, `HEAD`, and `OPTIONS` bypass CSRF checks.

### Unsafe methods (`POST`, `PUT`, `PATCH`, `DELETE`)

1. **Origin validation:** if an `Origin` header is present, it must exactly match one of `CORS_ORIGINS`. If `Origin` is absent but `Referer` is present, the parsed referer origin must also be in `CORS_ORIGINS`. A missing Origin/Referer is allowed for non-browser clients.
2. **Session-bound token:** if the request carries a session cookie that resolves to a valid Redis session, the `X-CSRF-Token` header must match the session's `csrfToken` using `crypto.timingSafeEqual`. Missing or invalid tokens return `403 Missing or invalid CSRF token`.
3. If there is no valid session cookie/session, the CSRF token check is skipped; protected routes then fail authentication with `401`.

The token is issued in the login response and returned by `GET /api/v1/auth/me` (and the replacement token by change-password).

### Registration and login notes

Normal register/login flows have no valid session yet, so no CSRF token is required. However the runtime guard is not hard-exempted for them: if a login request is sent while carrying a valid session cookie, it must also include that session's `X-CSRF-Token`. The OpenAPI enhancer omits the `X-CSRF-Token` parameter documentation for `/auth/register` and `/auth/login` because they are the session bootstrap endpoints.

## CORS and headers

- CORS allows configured origins with `credentials: true` and allowed request headers `Content-Type` and `X-CSRF-Token`; `X-Request-Id` is exposed.
- Global security headers: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `X-XSS-Protection: 0`, and a restrictive `Permissions-Policy`.

## Verification highlights

The verification suites exercise cookie flags, session ID/CSRF format, login rotation, old-session rejection, session listing/revocation ownership, password-change rotation and revocation of other sessions, CSRF failure without/with a wrong token, disallowed Origin `403`, session cleanup after membership removal, and session deletion on logout/revoke all.
