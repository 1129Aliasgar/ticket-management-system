# Verification Report

## Result

**Final verification run: 666 passed, 0 failed, 666 total checks.**

The final run was executed against a freshly dropped `ticket_verify` MongoDB database and cleared Redis `resolve:*` keys, with the compiled app running on port 5000. The unmodified check transcript is preserved in [`verification-run.txt`](./verification-run.txt).

```
=== Verification summary ===
Checks passed: 666; failed: 0; total: 666
```

Additional static/build checks after the final source changes:

```
tsc --noEmit: PASS
nest build: PASS
```

## Environment

| Component | Version / setting |
| --- | --- |
| OS | Windows (PowerShell), Docker-hosted MongoDB/Redis |
| Node.js | v24.14.1 |
| pnpm | 11.9.0 |
| MongoDB | v8.2.11 (`mongodb_server` container), standalone |
| Redis | 7.4.12 (`notion-redis` container) |
| App | `node dist/main.js`, `PORT=5000`, `MONGODB_URI=mongodb://localhost:27017/ticket_verify` |
| Test runner | `node scripts/verify/run.mjs` (`scripts/verify/*.mjs`, built-in fetch + ioredis) |

## Test setup and isolation

Before the final run:

1. `ticket_verify` was dropped (`db.dropDatabase()` in `mongosh`).
2. Existing Redis keys matching `resolve:*` were deleted via `SCAN` + `DEL` (only the verification namespace; other Redis data was not touched).
3. The application was restarted from the freshly built `dist/main.js` and `/health/ready` was confirmed.
4. `node scripts/verify/run.mjs` was executed and its complete output captured as `verify-run.log`.

The runner clears **only** `resolve:rate-limit:*` keys before each suite so that independent rate-limit windows do not leak between suites. It does not reset MongoDB or session/cache keys between suites; suites are intentionally ordered and share a growing fixture set (users, two organizations, tickets, comments, audit records). The final suite intentionally exercises the login limiter until the 21st request is blocked for 60 seconds; that temporary block is expected and expires automatically.

## Suites and counts

| Suite | Checks | Scope |
| --- | ---: | --- |
| basics | 19 | Health probes, `/api/v1` prefix, Swagger HTML/JSON/YAML, OpenAPI cookie scheme/envelope/error/pagination schemas, security headers, error envelopes, CORS preflight |
| auth | 93 | Registration, Argon2id/password non-exposure, generic 401s, cookie flags, CSRF bootstrap, login rotation, session list/revocation, password change rotation and revocation, logout |
| organizations | 92 | CSRF enforcement, org create/list/switch, membership add/list/role/remove, role protection rules, tenant access, org update/cache refresh, RBAC denials |
| catalog | 76 | Department/category CRUD, case-insensitive duplicate name conflicts, status changes, agent assignment, includeInactive rules, cache invalidation, validation |
| tickets | 84 | Creation/numbering/defaults/validation, tenant and customer scoping, updates with optimistic concurrency, assignment/department consistency, filtering/sorting/pagination/full-text search |
| ticket lifecycle | 72 | Status transitions and timestamps, invalid transition rejections, soft delete/restore, bulk assign validation and single-update behavior, audit records |
| comments | 56 | Public/internal comments, customer internal-note restrictions and hiding, pagination, author-only edit, IDOR, soft delete, moderation audit |
| analytics | 42 | Authorization/validation, overview/agent/department aggregates, cache behavior and invalidation after ticket and department mutations |
| audit | 37 | Authorization, filters/pagination, read-only immutability checks, cross-tenant isolation in organization B |
| tenant isolation | 69 | Cross-tenant denial while owner is active in org B, org deactivation/reactivation, membership removal clearing org/dept assignments/sessions, audit trail |
| rate limit | 26 | Login limiter blocks 21st attempt with 429, standard error envelope, blocks valid credentials too, readiness unaffected |
| **Total** | **666** | **0 failed** |

## Live API/Docs output after the final build

`GET /docs-json` on the running server:

```json
{"paths":35,"operations":48,"schemas":56,"openapi":"3.0.0","info":"ticket API","version":"1.0"}
```

The OpenAPI check in `suite-basics` additionally verified that `TicketListResponseDto`, `CommentListResponseDto`, and `AuditLogListResponseDto` are referenced by the paginated list endpoints and expose `items`, `page`, `limit`, `total`, `totalPages`, `hasNextPage`, and `hasPreviousPage`.

## Database evidence after the final run

MongoDB command output captured from `ticket_verify`:

```text
collections=audit_logs,categories,comments,counters,departments,memberships,organizations,tickets,users
users count=6 indexes=_id_|email_1
organizations count=2 indexes=_id_|slug_1|createdBy_1
memberships count=7 indexes=_id_|organizationId_1_userId_1|userId_1_isActive_1|organizationId_1_isActive_1_role_1|organizationId_1_departmentIds_1_isActive_1
departments count=2 indexes=_id_|organizationId_1_name_1|organizationId_1_isActive_1_name_1
categories count=2 indexes=_id_|organizationId_1_name_1|organizationId_1_isActive_1_name_1
tickets count=6 indexes=_id_|organizationId_1_ticketNumber_1|organizationId_1_deletedAt_1_status_1_createdAt_-1|organizationId_1_deletedAt_1_assignedAgentId_1_status_1|organizationId_1_deletedAt_1_departmentId_1_status_1|organizationId_1_deletedAt_1_customerId_1_createdAt_-1|organizationId_1_deletedAt_1_categoryId_1|organizationId_1_deletedAt_1_priority_1_createdAt_-1|organizationId_1_deletedAt_1_createdAt_-1|ticket_text_search
counters count=1 indexes=_id_
comments count=6 indexes=_id_|organizationId_1_ticketId_1_deletedAt_1_createdAt_1|organizationId_1_authorId_1
audit_logs count=71 indexes=_id_|organizationId_1_createdAt_-1|organizationId_1_resourceType_1_resourceId_1_createdAt_-1|organizationId_1_action_1_createdAt_-1|organizationId_1_actorId_1_createdAt_-1
orgs:
{
  _id: ObjectId('6b2d7d919b41e1f474032418'),
  name: 'Acme Support',
  slug: 'acme-support',
  isActive: true
}
{
  _id: ObjectId('6b2d7d919b41e1f47403241b'),
  name: 'Beta Corp',
  slug: 'beta-corp',
  isActive: true
}
audit=71
```

Ticket fixture state (6 tickets, all non-deleted):

| Ticket | Status | Priority | Version | Assigned agent | Department / category |
| --- | --- | --- | ---: | --- | --- |
| `ACM-000001` | `IN_PROGRESS` | `LOW` | 15 | agent | Technical Support / Bug |
| `ACM-000002` | `CLOSED` | `URGENT` | 5 | admin | Billing / Billing |
| `ACM-000003` | `OPEN` | `LOW` | 2 | — | Technical Support / Bug |
| `ACM-000004` | `OPEN` | `LOW` | 4 | — | Technical Support / Bug |
| `ACM-000005` | `OPEN` | `HIGH` | 2 | — | Technical Support / Bug |
| `ACM-000006` | `OPEN` | `MEDIUM` | 2 | — | Technical Support / Bug |

The indexes include the designed unique constraints (global user email and organization slug; tenant-scoped membership, ticket number, department/category case-insensitive names), the compound ticket query indexes, and the named text index `ticket_text_search`.

## Redis evidence after the final run

Redis key scan after the final run (captured after the short rate-limit block window expired):

```text
sessions [
  'resolve:session:18fc6d30-f9bb-4dea-86c5-a15862e3ca86',
  'resolve:session:3d7eee34-c864-4a03-bc40-56d87ed1ec08',
  'resolve:session:fba3b184-8777-4407-95a6-3d6d5394fa0c',
  'resolve:session:21767a89-8f86-4457-9566-7155a8292021',
  'resolve:session:5578773c-74d0-4a5c-8e77-4ab15910fbd8',
  'resolve:session:05503468-c950-4d40-946f-3d3bd0efe05c'
]
user-sets [
  'resolve:user-sessions:6b2d7d8e9b41e1f474032415',
  'resolve:user-sessions:6b2d7d8e9b41e1f474032417',
  'resolve:user-sessions:6b2d7d8e9b41e1f474032412',
  'resolve:user-sessions:6b2d7d8e9b41e1f474032414',
  'resolve:user-sessions:6b2d7d8e9b41e1f474032413',
  'resolve:user-sessions:6b2d7d8e9b41e1f474032416'
]
cache [
  'resolve:cache:{6b2d7d919b41e1f47403241b}:org:6b2d7d919b41e1f47403241b',
  'resolve:cache:{6b2d7d919b41e1f474032418}:org:6b2d7d919b41e1f474032418',
  'resolve:cache:{6b2d7d919b41e1f474032418}:departments:item:6b2d7d939b41e1f47403242c'
]
rate-limit keys []
```

This confirms the expected live namespaces: Redis JSON sessions, per-user session sets, tenant-prefixed JSON cache keys, and no lingering rate-limit keys after expiry.

## Coverage notes and boundaries

- Suites exercise both positive flows and negative/security cases: validation errors, unknown fields, duplicate/conflict responses, stale ticket versions, invalid transitions, tenant isolation, customer IDOR/internal-note hiding, malformed JSON envelopes, CSRF/Origin failures, session rotation/revocation, cache invalidation, audit immutability, and rate limiting.
- Verification is black-box HTTP testing plus MongoDB/Redis inspection; it does not include load/soak testing, chaos/failover tests, or production deployment validation.
- The `ticket_verify` database and Redis `resolve:*` keys are verification-only state and are not required for production.

## Reproducing

1. Start MongoDB and Redis and ensure the configured `MONGODB_URI` / Redis host/port are reachable.
2. Create a dedicated verification database (do not target production) and clear only its Redis `resolve:*` keys.
3. Build and start the app with the verification DB, e.g. `pnpm build` then `MONGODB_URI=mongodb://localhost:27017/ticket_verify PORT=5000 node dist/main.js`.
4. Wait for `GET http://localhost:5000/health/ready` to return 200.
5. Run `node scripts/verify/run.mjs` and inspect the summary line. The final rate-limit suite will block login for 60 seconds as part of its assertions.
