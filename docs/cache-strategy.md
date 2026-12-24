# Cache Strategy

Redis is used for tenant-scoped, best-effort JSON response caching in addition to sessions and rate limiting. MongoDB remains the source of truth.

## Key format and service behavior

`CacheService` builds keys as:

```text
resolve:cache:{<organizationId>}:<part1>:<part2>:...
```

The organization ID is enclosed in braces, mirroring a Redis hash-tag style prefix while remaining a plain string key. Values are JSON-serialized.

- Default TTL: `CACHE_TTL_SECONDS` (default `60`, validated `1..3600`).
- `get`/`set`/`getOrSet` fail open: Redis errors are logged as warnings, reads return `null`, and writes are skipped so requests still hit MongoDB.
- `getOrSet` reads the key, calls the factory on miss, then writes the result with the default or supplied TTL.
- Invalidation uses `SCAN MATCH <tenant-prefix>* COUNT 100` and `DEL`s matching keys in batches; exact invalidation uses `DEL`. Invalidation failures are logged and do not fail the mutation.

## Cached data

| Data | Key suffix | TTL | Read path |
| --- | --- | --- | --- |
| Analytics overview | `analytics:overview:<days>` | `CACHE_TTL_SECONDS` (60) | `getOrSet` |
| Analytics by agent | `analytics:agents` | `CACHE_TTL_SECONDS` (60) | `getOrSet` |
| Analytics by department | `analytics:departments` | `CACHE_TTL_SECONDS` (60) | `getOrSet` |
| Department list | `departments:list:active` or `departments:list:all` | `CACHE_TTL_SECONDS` (60) | `getOrSet` |
| Department item | `departments:item:<id>` | 120 s | manual get/set |
| Category list | `categories:list:active` or `categories:list:all` | `CACHE_TTL_SECONDS` (60) | `getOrSet` |
| Category item | `categories:item:<id>` | 120 s | manual get/set |
| Organization record | `org:<organizationId>` | 120 s | manual get/set |

Department and category item cache hits still apply role visibility checks: an inactive cached item is hidden from `CUSTOMER` callers as `404`.

## Invalidation rules

| Mutation | Invalidated tenant cache prefixes |
| --- | --- |
| Ticket create, update, assign, status change, soft delete, restore, bulk assign | `analytics:` |
| Department create, update, status change, agent replacement | `departments:`, `analytics:` |
| Membership add, reactivate, role change, deactivation | `departments:`, `analytics:` |
| Category create, update, status change | `categories:` |
| Organization update or status change | exact `org:<organizationId>` key |

Notes:

- Ticket mutations do not cache ticket lists/details; ticket reads query MongoDB directly.
- Comments do not affect analytics, so comment mutations do not invalidate analytics.
- A membership role change or deactivation affects effective department agent membership, hence `departments:` and `analytics:` invalidation.
- Department agent replacement updates memberships' `departmentIds` in both directions and invalidates department/analytics data.

## Tenant isolation and consistency

- Every cache key is scoped by `organizationId`; invalidation patterns also start with that tenant prefix, so clearing one tenant cannot delete another tenant's keys.
- Cache writes are last-writer-wins and mutations invalidate after MongoDB updates. A brief race can repopulate a key with pre-mutation data between the DB write and invalidation; TTL bounds any staleness.
- There is no Redis pub/sub bus; all app instances point at the same Redis, so key invalidation is shared across instances.
- Redis outage degrades cache to misses (fail-open) but also affects sessions and readiness checks, which require Redis.

## Related Redis namespaces

- Sessions: `resolve:session:*`, `resolve:user-sessions:*`
- Cache: `resolve:cache:*`
- Rate limiting: `resolve:rate-limit:{<throttler>:<tracker>}:counter` and `:block`
