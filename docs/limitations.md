# Limitations and Scope

This backend implements the requested multi-tenant helpdesk API. The following items are intentionally out of scope or remain operational/technical limitations.

## Out of scope by design

- Email delivery, email verification, password reset/recovery, and invitation emails
- AI features, chat assistants, or automatic ticket triage
- File attachments/object storage
- Queues/message brokers (Kafka, RabbitMQ, BullMQ) and asynchronous background workers
- WebSockets/real-time notifications
- Frontend application
- Prometheus, Grafana, Loki, Tempo, OpenTelemetry, or other external observability stacks
- JWT, OAuth/OIDC, SSO, MFA, or social login
- Billing, SLAs, canned responses, satisfaction surveys, or reporting exports

## Functional limitations

- **Users:** there is no user listing endpoint and no endpoint to deactivate a user account. User records are created by registration and discovered for membership addition by email.
- **Organization membership:** membership removal is a soft deactivation. There is no hard-delete, ownership transfer endpoint, or multi-owner management UI; the last active owner is protected from demotion/removal. Role changes clear department assignments when the new role is `CUSTOMER`.
- **Catalog pagination:** department/category/permission lists return arrays, not paginated envelopes. Ticket, comment, and audit lists are paginated (`page` default 1, `limit` default 20, max 100). Organizations, members, departments, and categories lists are not paginated.
- **Ticket numbering:** prefixes are 2–5 uppercase alphanumeric characters. Changing an organization's prefix affects only newly created tickets; existing numbers are unchanged. Counter values can have gaps after failed/retried inserts.
- **Ticket transitions:** status changes must follow the fixed transition table; there is no arbitrary admin override. `status` and assignment have dedicated endpoints and cannot be changed via the generic ticket PATCH.
- **Bulk operations:** only bulk assignment exists (1–100 unique ticket IDs), and it does not perform per-ticket version checks. There is no bulk status change or bulk delete.
- **Search:** ticket search uses MongoDB `$text` over title, description, and tags with the default text-index language behavior. It is not an external search engine; there is no relevance sorting, fuzzy matching, or highlighting beyond the fixed sort fields (`createdAt`, `updatedAt`, `priority`, `status`, `ticketNumber`) with `asc`/`desc`.
- **Comments:** comments are flat (no threading, reactions, mentions, or attachments). Edits are author-only; deletion is soft and moderators can delete others' comments with an audit entry.
- **Analytics:** overview trend days are limited to 1–90 and bucketed in UTC. Analytics are computed from MongoDB aggregations and cached; there are no scheduled snapshots, exports, or custom date-range endpoints beyond the trend window.
- **Audit logs:** read-only through the API, with filters for action, resource type/id, actor, and from/to timestamps. There is no export, retention/archival, tamper-evident hashing, or write endpoint.
- **Health:** `/health/live` reports process liveness; `/health/ready` pings MongoDB and Redis with timeouts and bypasses the response envelope and throttling.

## Technical and operational limitations

- **MongoDB topology:** standalone MongoDB only; no replica-set transactions. Cross-document consistency relies on ordering, unique indexes, atomic single-document operations, and limited compensation (see [Database schema](./database-schema.md)). Use a replica set and transactions if stronger multi-document atomicity is required.
- **No scheduled cleanup:** expire Redis session keys via TTL, but per-user session sets and stale entries are cleaned opportunistically when sessions are listed/revoked. Soft-deleted tickets/comments and audit logs have no retention purge job.
- **Rate limiting:** Redis-backed fixed-window Lua limiter keyed by `req.socket.remoteAddress`. Behind a reverse proxy, configure trusted proxy handling at the infrastructure layer or add application support for forwarded client IPs; otherwise clients share the proxy bucket. Distributed attacks across IPs are not prevented.
- **Proxy/TLS responsibilities:** TLS termination, HSTS, secure proxy configuration, and secure Redis network isolation are deployment responsibilities, not handled inside the Node process.
- **Caching:** cache is best-effort and fail-open for reads/writes. Invalidation uses Redis `SCAN` over tenant-prefixed patterns; a mutation and a concurrent read can briefly repopulate stale data until TTL expiry. No cache stampede locking or pub/sub invalidation bus is implemented.
- **Snapshots of API docs:** Swagger is enabled by default and publicly accessible at `/docs`, `/docs-json`, `/docs-yaml`; disable it with `SWAGGER_ENABLED=false` when the schema should not be public.
- **Verification harness:** `scripts/verify` is an integration/verification script that expects a running server and dedicated verification DB/Redis namespace. It is not a unit-test suite and does not cover load, soak, failover, or browser behavior. Its final rate-limit suite blocks login for 60 seconds by design.
- **Logging:** Pino logs go to stdout/stderr with redaction of common secret fields. There is no log shipping, rotation, or external telemetry integration in scope.
- **JSON only:** request bodies are JSON (and URL-encoded form bodies are parsed with `extended: false`), with a configurable `BODY_LIMIT` (default `1mb`). Uploads and streaming bodies are not supported.

## Configuration limitations

- `SESSION_TTL_SECONDS` is bounded to 60–2,592,000 seconds.
- `CACHE_TTL_SECONDS` is bounded to 1–3600 seconds; individual cache paths use fixed 120 s TTLs where noted.
- `COOKIE_SECURE` defaults to `true` in production when unset, but an explicit env value can override it. Operators must ensure production uses HTTPS and `COOKIE_SECURE=true`; `SameSite=none` without TLS is not enforced at startup.
- Swagger and all API behavior require valid `MONGODB_URI`, `REDIS_HOST`, and `REDIS_PORT`; invalid environment configuration fails startup validation.
- There is no built-in seed script; verification fixtures are created through the public API by `scripts/verify/run.mjs`.
