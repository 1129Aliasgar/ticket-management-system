# Architecture

`ticket` is a multi-tenant helpdesk/ticket-management backend built as a modular monolith. It uses NestJS 12 on Node.js, the native Node HTTP adapter (`NodeAdapter` from `@nestjs/platform-node`), MongoDB/Mongoose for persistence, Redis/ioredis for sessions, caching, and rate limiting, and Pino for structured logs.

## Runtime shape

- **Entry point:** `src/main.ts` creates a `NestNodeApplication` with `NodeAdapter`, registers shutdown hooks, global validation, CORS, body parsers, the global prefix, and Swagger.
- **Root module:** `src/app.module.ts` imports infrastructure modules, business modules, and the global exception filter and response interceptor.
- **Business API prefix:** all business, auth, and session routes live under `/api/v1`. Health probes are explicitly excluded and stay at `/health/live` and `/health/ready`.
- **OpenAPI:** Swagger UI is served at `/docs`, JSON at `/docs-json`, and YAML at `/docs-yaml`. It is enabled by default and can be disabled with `SWAGGER_ENABLED=false`.
- **Stateless application processes:** session state is in Redis, persistent state is in MongoDB, and there is no required sticky-session affinity. Multiple app instances can share the same MongoDB and Redis.

## Module map

| Area | Location | Responsibility |
| --- | --- | --- |
| Configuration | `src/config` | Validated environment (`@nestjs/config` + Joi), app/database/Redis config |
| Database | `src/core/database` | Mongoose connection, pool settings, retry configuration |
| Redis | `src/core/redis` | Shared ioredis client and graceful shutdown |
| Context/logging | `src/core/context`, `src/core/logger` | Per-request UUID, `X-Request-Id`, AsyncLocalStorage, Pino logging/redaction |
| Sessions | `src/core/session` | Redis session storage, cookie handling, rotation, revocation, CSRF token storage |
| Cache | `src/core/cache` | Tenant-scoped JSON response cache and prefix invalidation |
| Rate limiting | `src/core/rate-limit` | Redis-backed throttler storage and global/login/password limits |
| Health | `src/core/health` | Liveness and readiness (MongoDB + Redis) |
| Swagger | `src/core/swagger` | OpenAPI builder plus envelope, CSRF, and error-response augmentation |
| Auth | `src/modules/auth` | Register, login, logout, `me`, password change, session listing/revocation |
| Users | `src/modules/users` | User schema/repository; `password` is never returned |
| Organizations | `src/modules/organizations` | Organizations, active-organization switching, memberships and role management |
| Catalog | `src/modules/departments`, `src/modules/categories` | Departments, agent-to-department assignment, ticket categories |
| Tickets | `src/modules/tickets` | Ticket CRUD, numbering, assignment, lifecycle transitions, search, soft delete/restore, bulk assign |
| Comments | `src/modules/comments` | Public comments and internal notes, moderation, soft delete |
| Analytics | `src/modules/analytics` | MongoDB aggregation pipelines for overview, agent, and department workload |
| Audit | `src/modules/audit` | Append-only audit writes and read-only tenant-scoped audit listing |
| Common | `src/common` | Guards, decorators, RBAC, DTOs, pagination, response/error envelopes, security headers |

## HTTP request lifecycle

1. **Request context middleware** (`RequestContextMiddleware`) creates a UUID, stores it in `AsyncLocalStorage`, sets `X-Request-Id`, and logs a completion record with method, path, status, and duration.
2. **Security headers middleware** adds `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `X-XSS-Protection: 0`, and a restrictive `Permissions-Policy`.
3. **Body parsing:** JSON and URL-encoded bodies are accepted up to `BODY_LIMIT` (default `1mb`). Malformed JSON is converted to the standard error envelope.
4. **CORS:** configured by `CORS_ORIGINS` (comma-separated allowlist), with credentials enabled and `X-CSRF-Token` allowed. `X-Request-Id` is exposed.
5. **Global guards, in order:**
   - `ThrottlerGuard` (Redis-backed, global default 300 requests / 60 s per IP),
   - `CsrfGuard` (Origin/Referer validation and session-bound CSRF token check),
   - `AuthGuard` (cookie → Redis session → active user, sliding TTL; resolves active organization and membership when required),
   - `RolesGuard` and `PermissionsGuard` (role/permission metadata checks).
6. **ValidationPipe:** `whitelist: true`, `forbidNonWhitelisted: true`, `transform: true`, unknown values forbidden; DTOs define all accepted fields and types.
7. **Controller → service → repository/model** layers. Services enforce tenant and role rules even where no declarative permission decorator is used.
8. **Response interceptor** wraps normal handler results in the success envelope. Health routes skip this transform.
9. **Global exception filter** converts HTTP and unexpected exceptions into the standard error envelope, including `requestId`, path, and timestamp; unexpected 5xx errors are logged.

## API response envelopes

Success (except raw health responses):

```json
{
  "success": true,
  "statusCode": 200,
  "data": {},
  "requestId": "uuid",
  "timestamp": "ISO-8601"
}
```

Error:

```json
{
  "success": false,
  "statusCode": 400,
  "message": "string or string[]",
  "error": "Bad Request",
  "requestId": "uuid",
  "path": "/api/v1/tickets",
  "timestamp": "ISO-8601"
}
```

Paginated list endpoints return `{ items, page, limit, total, totalPages, hasNextPage, hasPreviousPage }` inside `data`.

## Route groups

| Group | Endpoints |
| --- | --- |
| Health | `GET /health/live`, `GET /health/ready` |
| Auth | `POST /api/v1/auth/register`, `POST /api/v1/auth/login`, `GET /api/v1/auth/me`, `POST /api/v1/auth/logout`, `PATCH /api/v1/auth/change-password` |
| Sessions | `GET /api/v1/sessions`, `DELETE /api/v1/sessions/:id`, `DELETE /api/v1/sessions` |
| Organizations | `POST /api/v1/organizations`, `GET /api/v1/organizations`, `GET /api/v1/organizations/:id`, `PATCH /api/v1/organizations/:id`, `PATCH /api/v1/organizations/:id/status`, `POST /api/v1/organizations/:id/switch` |
| Members | `GET/POST /api/v1/organizations/:id/members`, `PATCH /api/v1/organizations/:id/members/:memberId/role`, `DELETE /api/v1/organizations/:id/members/:memberId` |
| Departments | `GET/POST /api/v1/departments`, `GET/PATCH /api/v1/departments/:id`, `PATCH /api/v1/departments/:id/status`, `PATCH /api/v1/departments/:id/agents` |
| Categories | `GET/POST /api/v1/categories`, `GET/PATCH /api/v1/categories/:id`, `PATCH /api/v1/categories/:id/status` |
| Tickets | `GET/POST /api/v1/tickets`, `GET/PATCH/DELETE /api/v1/tickets/:id`, `PATCH /api/v1/tickets/:id/assign`, `PATCH /api/v1/tickets/:id/status`, `PATCH /api/v1/tickets/:id/restore`, `PATCH /api/v1/tickets/bulk/assign` |
| Comments | `GET/POST /api/v1/tickets/:id/comments`, `PATCH/DELETE /api/v1/comments/:id` |
| Analytics | `GET /api/v1/analytics/overview`, `GET /api/v1/analytics/agents`, `GET /api/v1/analytics/departments` |
| Audit | `GET /api/v1/audit-logs` |

The live OpenAPI document exposes 35 paths and 48 operations with 56 component schemas.

## Multi-tenancy model

- Shared collections carry an `organizationId` on every tenant-owned document.
- The active organization is stored in the Redis session. Tenant routes (`@RequireOrganization()`) resolve it on every request, verify an active membership for the user, and verify the organization itself is active.
- Queries and writes include `organizationId`; repositories use organization-scoped find/update methods. Cross-tenant IDs generally produce `404 Not Found` or `403 Forbidden`, depending on the route.
- Unique constraints that are tenant-scoped (ticket number, department/category name) include `organizationId`.
- Cache keys are prefixed with the tenant ID: `resolve:cache:{organizationId}:...`.

## Ticket workflow

- Creation allocates a per-organization sequence from MongoDB `counters` via atomic `findOneAndUpdate({ _id: "ticket:<orgId>" }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: "after" })`. Ticket numbers use the organization's `ticketNumberPrefix` plus a 6-digit zero-padded sequence (e.g. `ACM-000001`). Unique-index conflicts are retried up to five times.
- Tickets start `OPEN`. Allowed status transitions are defined in `src/common/enums/ticket.enums.ts`:

| From | Allowed to |
| --- | --- |
| `OPEN` | `IN_PROGRESS`, `RESOLVED`, `CLOSED` |
| `IN_PROGRESS` | `OPEN`, `RESOLVED`, `CLOSED` |
| `RESOLVED` | `CLOSED`, `REOPENED` |
| `CLOSED` | `REOPENED` |
| `REOPENED` | `OPEN`, `IN_PROGRESS`, `RESOLVED`, `CLOSED` |

- `resolvedAt`, `closedAt`, and `reopenedAt` are maintained on transitions. `REOPENED` clears `resolvedAt` and `closedAt`; `CLOSED` sets `closedAt` and preserves/sets `resolvedAt`.
- Assignment requires an active organization member with role `OWNER`, `ADMIN`, or `AGENT` who is assigned to the ticket's active department.
- Ticket update, assignment, and status change use an atomic filter on `{ _id, organizationId, deletedAt: null, version }` and `$inc: { version: 1 }`. A stale version returns `409 Conflict`.
- Soft delete sets `deletedAt`/`deletedBy` and increments `version`; restore clears them and increments `version`. Audit records are preserved.

## Analytics and audit

- Analytics use MongoDB aggregation pipelines scoped by `organizationId`; deleted tickets are excluded from workload/status counts and counted separately in the overview.
- Audit logs are written for organization updates/status, membership changes, department/category changes, ticket create/update/assign/status/delete/restore, bulk assignments, and moderation deletes by non-authors. The API exposes only `GET /api/v1/audit-logs`; there are no write endpoints.

## Related documentation

- [Database schema and indexes](./database-schema.md)
- [Sessions, cookies, and CSRF](./sessions-and-csrf.md)
- [Cache strategy](./cache-strategy.md)
- [RBAC matrix](./rbac.md)
- [Verification report](./verification-report.md)
- [Security review](./security-review.md)
- [Limitations and scope](./limitations.md)
