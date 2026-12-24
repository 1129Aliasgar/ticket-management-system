# Security Review

This review covers the implemented application code, API behavior, and the live verification results. It is not a third-party penetration test or a production infrastructure audit.

## Implemented controls

| Area | Control |
| --- | --- |
| Authentication | Opaque server-side sessions in Redis; no JWT/refresh tokens. Session ID is a random UUID delivered only in an HttpOnly cookie. |
| Password storage | Argon2id (`memoryCost: 19456`, `timeCost: 2`, `parallelism: 1`) with automatic rehash when parameters need updating. `passwordHash` is `select: false` and never included in response DTOs. |
| Login hardening | Generic `401 Invalid email or password` for unknown email, wrong password, and inactive user; dummy Argon2id verification for unknown emails to reduce timing differences. |
| Session rotation | Login creates a new session ID and destroys the prior session identified by the cookie. Password change rotates the current session ID/CSRF token and revokes all other sessions. |
| Session revocation | Logout deletes the current session; users can list and revoke only their own sessions; revoke-all deletes every session and clears the cookie. Inactive/missing users have their sessions destroyed on the next authenticated request. |
| Cookies | HttpOnly, Path=/, host-only (no Domain), configurable SameSite (`lax` default), Max-Age tied to session TTL, `Secure` configurable/default-on in production. |
| CSRF | Session-bound 32-byte random token checked with `timingSafeEqual` on unsafe methods; Origin/Referer validation against the CORS allowlist. Token returned only by login, `GET /auth/me`, and password change. |
| CORS | Explicit origin allowlist, `credentials: true`, restricted allowed headers (`Content-Type`, `X-CSRF-Token`), `X-Request-Id` exposed. No wildcard origin. |
| Authorization | Role and permission guards plus service-level role checks. Tenant routes require an active membership and active organization resolved from the session's active organization. Owner-protection rules prevent removing/demoting the last owner; admins cannot manage owners/admins. |
| Tenant isolation | `organizationId` filter on tenant reads/writes; scoped unique indexes; cross-tenant IDs rejected; customers restricted to their own tickets and denied internal notes. |
| Input handling | Global `ValidationPipe` with whitelist, `forbidNonWhitelisted`, transform, and unknown-value rejection. JSON/urlencoded body limit configurable (`1mb` default). Mongo ID validation utilities used on path/query IDs. |
| Rate limiting | Redis-backed atomic Lua counter/block storage. Global 300 req/60 s per IP; register 10/60 s; login 20/60 s with 60 s block; change-password 10/60 s. Health checks skip throttling. Rate limiter fails closed with `503` if Redis is unavailable. |
| Error handling | Unified error envelope with `requestId`, `path`, status, message, and timestamp. Unexpected 5xx errors are logged server-side; non-5xx exception messages are returned as controlled HTTP errors. Malformed JSON produces a standard 400 envelope. |
| Logging | Pino structured logs with request ID and redaction paths for password, token, authorization, cookie, passwordHash, and Set-Cookie fields. |
| Headers | `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `X-XSS-Protection: 0`, restrictive `Permissions-Policy`. |
| Concurrency | Ticket updates require the current `version`; stale writes return `409`. Ticket number allocation uses an atomic counter and unique index. |
| Audit trail | Security-relevant mutations and moderator comment deletions are recorded in `audit_logs`; the API exposes read-only listing to owners/admins. |

## Residual risks and deployment requirements

| Item | Severity if unaddressed | Finding and recommendation |
| --- | --- | --- |
| TLS / cookie transport | High | The app terminates plain HTTP; TLS must be terminated by a trusted reverse proxy or load balancer. Set `COOKIE_SECURE=true` in production (the default when unset in production) and use HTTPS-only clients. If `COOKIE_SAME_SITE=none`, `Secure` is required by browsers; avoid that combination without TLS. Add HSTS at the TLS terminator; the app does not emit HSTS itself. |
| Redis exposure and availability | High | Redis stores session IDs, CSRF tokens, cached tenant data, and rate-limit counters. It must be on a private network with authentication/TLS as appropriate. If Redis is unavailable, authentication/sessions fail and rate limiting returns `503`; cache reads fail open. There is no application-level encryption of Redis values. |
| Session IDs returned by `GET /sessions` | Medium | The listing returns raw session IDs so users can call `DELETE /sessions/:id`. Because the session ID is also the cookie value, an attacker with same-origin script execution (XSS) could read the API response and steal another session ID despite HttpOnly cookies. Mitigate with strict frontend CSP/output escaping; a future hardening option is exposing a separate public revocation handle instead of the raw session ID. |
| Rate-limit tracker behind proxies | Medium | The throttler tracker uses `req.socket.remoteAddress`. Behind a reverse proxy all clients may share the proxy's address, causing shared limits and allowing one client to throttle others; `X-Forwarded-For` is not trusted. Deploy with the proxy preserving client IP where required or add an explicitly trusted-proxy configuration. Limits are IP-based and do not stop distributed credential stuffing or targeted lockout of a shared IP. |
| No multi-document transactions | Medium | MongoDB standalone is a fixed constraint. Multi-document flows (e.g., organization + owner membership + audit, ticket mutation + audit) are not atomic. Organization creation compensates by deleting the organization if membership creation fails, but an audit write or later step failure can leave partial state. Use replica-set transactions if atomic cross-document guarantees become required. |
| Account enumeration on registration | Low | Login failures are generic, but `POST /auth/register` returns `409 Email already registered` for an existing account. This confirms account existence. If that matters for the product, return a generic accepted response and verify via email in a future scope. |
| No email verification, password reset, or MFA | Medium (product scope) | These are explicitly out of scope. Accounts can register with any email string they control syntactically; there is no recovery flow or second factor. |
| Password policy | Low–Medium | Only length 15–128 characters and “new differs from current” are enforced; there is no breached-password check, complexity rule, or reuse history. Argon2id hashing and rate limits mitigate guessing. Consider breach-list checks in a future iteration. |
| Audit integrity and retention | Low–Medium | The API is read-only for audit logs, but database administrators can alter/delete documents. There is no hash chain, WORM storage, retention policy, or archival/export. Audit records include before/after values that may contain user IDs/emails; protect database access and backups accordingly. |
| Stored content handling | Low–Medium | Comment/ticket/description fields are stored and returned as plain text. The API performs no HTML sanitization because it returns JSON; every client must escape rendered content to prevent XSS. A strict Content-Security-Policy should be applied by the frontend/hosting layer. |
| Bulk assign concurrency semantics | Low | Bulk assign intentionally validates membership/department once and applies a single `updateMany` without per-ticket version checks. A concurrent single-ticket update can be overwritten by assignment. This is a documented trade-off; use per-ticket assignment where strict optimistic concurrency is needed. |
| Docs exposure | Low | Swagger UI/JSON/YAML at `/docs*` is public when enabled. Disable with `SWAGGER_ENABLED=false` in environments where the API schema should not be public, and protect the docs route at the gateway if needed. |
| Account/user administration endpoints | Low (scope) | There is no API to deactivate an account (`isActive=false`) or list users directly; inactive users are handled in login/guards but account lifecycle administration is not exposed. User management is limited to organization memberships. |

## Verification evidence

Live checks included in the 666-check run cover:

- cookie flags and UUID session IDs, CSRF token format, missing/wrong CSRF token `403`, disallowed Origin `403`;
- session rotation on login and password change, old-session rejection, session ownership checks, logout and revoke-all;
- generic invalid-login responses equal across unknown email and wrong password;
- tenant isolation, cross-tenant 404/403 behavior, customer ticket/comment isolation, internal note hiding;
- RBAC denials and owner/admin protection rules;
- optimistic concurrency `409`, invalid status transitions, bulk-assign validation;
- error envelope shape, malformed JSON handling, security headers, CORS preflight;
- Redis-backed rate-limit blocking (including correct credentials blocked) and health readiness unaffected.

No critical or high-severity code-level defect was identified within the implemented scope; the highest-priority items are deployment controls (TLS, Redis protection, proxy-aware rate limiting) and the residual session-ID exposure under XSS noted above.
