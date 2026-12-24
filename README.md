# ticket

Multi-tenant helpdesk/ticket-management backend built with NestJS 12, MongoDB/Mongoose, and Redis.

Business routes live under `/api/v1`. Authentication uses server-side Redis sessions delivered through HttpOnly cookies (no JWT), with CSRF protection, role-based access control, tenant isolation, analytics, and an append-only audit trail.

## Features

- Email/password authentication with Argon2id hashing
- Opaque Redis sessions: rotation, sliding expiry, listing, revocation, logout, and password-change revocation
- CSRF protection using a session-bound token plus Origin/Referer validation
- Multi-tenant organizations with active-organization switching and membership roles (`OWNER`, `ADMIN`, `AGENT`, `CUSTOMER`)
- Departments with agent assignment, ticket categories, and organization-scoped settings
- Tickets: per-organization numbering, filtering, full-text search, sorting, pagination, optimistic concurrency, assignment, lifecycle transitions, soft delete/restore, and bulk assignment
- Comments and internal notes with customer isolation and moderation
- Aggregation-based analytics with tenant-scoped Redis caching
- Read-only audit log API for owners/admins
- Redis-backed rate limiting, structured Pino logging, health probes, and Swagger/OpenAPI
- Standard success and error response envelopes with request IDs

## Requirements

- Node.js 24+ and pnpm 11+
- MongoDB 8 (standalone is sufficient)
- Redis 7

## Quick start

```bash
pnpm install
cp .env.example .env
# Edit .env with your MongoDB/Redis connection details
pnpm build
pnpm start:prod
```

The app listens on `PORT` (default `3000`; `5000` is used by the verification scripts and Postman collection defaults).

Health checks:

- `GET http://localhost:5000/health/live`
- `GET http://localhost:5000/health/ready`

## Environment

Copy `.env.example` to `.env` and adjust values as needed. Do not commit `.env`.

| Variable | Description | Default / example |
| --- | --- | --- |
| `NODE_ENV` | Runtime environment | `development` |
| `PORT` | HTTP port | `5000` |
| `APP_NAME` | Service name used in logs | `resolve-api` |
| `MONGODB_URI` | MongoDB connection URI | `mongodb://localhost:27017/resolve` |
| `REDIS_HOST`, `REDIS_PORT` | Redis connection | `localhost`, `6379` |
| `LOG_LEVEL` | Pino log level | `debug` |
| `BODY_LIMIT` | JSON/urlencoded body size limit | `1mb` |
| `CORS_ORIGINS` | Comma-separated allowed origins | `http://localhost:3000` |
| `SESSION_COOKIE_NAME` | Session cookie name | `resolve_sid` |
| `SESSION_TTL_SECONDS` | Session lifetime (`60`–`2592000`) | `604800` |
| `COOKIE_SECURE` | Add `Secure` to the session cookie | `false` locally, defaults to `true` in production |
| `COOKIE_SAME_SITE` | `lax`, `strict`, or `none` | `lax` |
| `CACHE_TTL_SECONDS` | Default response cache TTL (`1`–`3600`) | `60` |
| `SWAGGER_ENABLED` | Serve Swagger/OpenAPI routes | `true` |

## API documentation

With the app running and Swagger enabled:

- Swagger UI: `http://localhost:5000/docs`
- OpenAPI JSON: `http://localhost:5000/docs-json`
- OpenAPI YAML: `http://localhost:5000/docs-yaml`

The current OpenAPI document exposes 35 paths, 48 operations, and 56 schemas. Protected operations use the `resolve_sid` cookie; unsafe methods also require the `X-CSRF-Token` header returned by login or `GET /api/v1/auth/me`.

## Postman

Import [`postman/ticket-api.postman_collection.json`](./postman/ticket-api.postman_collection.json) into Postman (v2.1 collection).

- Set `baseUrl` (default `http://localhost:5000`) and `origin` (default `http://localhost:3000`, must be allowed by `CORS_ORIGINS`).
- Use a fresh database or change the bootstrap emails/passwords in collection variables.
- The collection's pre-request script attaches `Origin` and `X-CSRF-Token` automatically; login responses update the CSRF variable.
- Requests cover all 48 documented operations plus health, OpenAPI, and error examples.

## Verification

The verification runner exercises the live HTTP API and inspects resulting state through API responses. It expects a running server and a dedicated verification database/Redis namespace.

```bash
# Example against a dedicated verification database
MONGODB_URI=mongodb://localhost:27017/ticket_verify PORT=5000 node dist/main.js

# In another terminal
node scripts/verify/run.mjs
```

Final verified result: **666 passed, 0 failed, 666 total checks** across 11 suites. See the [verification report](./docs/verification-report.md) for environment details, per-suite counts, database/index evidence, and the full transcript in [`docs/verification-run.txt`](./docs/verification-run.txt).

The final rate-limit suite intentionally triggers a 60-second login block on the verification server; it expires automatically. Clearing only `resolve:rate-limit:*` in Redis resets that verification state.

## Project structure

```text
src/
  common/        guards, decorators, RBAC, DTO helpers, response envelopes
  config/        validated environment configuration
  core/          database, Redis, sessions, cache, rate limiting, health, Swagger, logging
  modules/       auth, users, organizations, departments, categories, tickets, comments, analytics, audit
scripts/verify/  live API verification suites and runner
docs/            architecture, schema, sessions/CSRF, caching, RBAC, security, limitations, verification
postman/         Postman collection
```

## Documentation

- [Architecture](./docs/architecture.md)
- [Database schema and indexes](./docs/database-schema.md)
- [Sessions, cookies, and CSRF](./docs/sessions-and-csrf.md)
- [Cache strategy](./docs/cache-strategy.md)
- [RBAC and access control](./docs/rbac.md)
- [Verification report](./docs/verification-report.md)
- [Security review](./docs/security-review.md)
- [Limitations and scope](./docs/limitations.md)

## Deployment notes

- Terminate TLS in front of the app and use `COOKIE_SECURE=true` in production.
- Protect Redis and MongoDB with network isolation and authentication appropriate for your environment.
- Redis stores sessions, CSRF tokens, cache entries, and rate-limit counters; Redis unavailability affects sessions and rate limiting.
- Configure `CORS_ORIGINS` explicitly; wildcard origins are not used.
- Multi-document transactions are not required or used (standalone MongoDB); see [Database schema and indexes](./docs/database-schema.md) for consistency mechanisms.
- Out of scope: email, verification/password reset, AI features, file attachments, queues, WebSockets, real-time notifications, frontend, and external observability stacks.
