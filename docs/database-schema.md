# Database Schema and Indexes

Persistence uses MongoDB 8 with Mongoose 9. All tenant-owned collections share the same database and carry `organizationId`. The deployment target is a standalone MongoDB server, so there are no multi-document transactions or replica-set features.

## Collections

### `users`

| Field | Type | Notes |
| --- | --- | --- |
| `_id` | ObjectId | Primary key |
| `name` | String | 2–100 chars, trimmed |
| `email` | String | Lowercased, max 254, unique globally |
| `passwordHash` | String | Argon2id hash, `select: false` |
| `passwordChangedAt` | Date \| null | Updated on password change |
| `isActive` | Boolean | Default `true`; inactive users cannot log in |
| `lastLoginAt` | Date \| null | Updated on login |
| `createdAt`, `updatedAt` | Date | Mongoose timestamps |

Indexes: `{ email: 1 }` unique.

### `organizations`

| Field | Type | Notes |
| --- | --- | --- |
| `_id` | ObjectId | Primary key |
| `name` | String | 2–100 chars, trimmed |
| `slug` | String | Lowercase, max 90, unique globally |
| `description` | String | Default `''`, max 500 |
| `settings` | Object | `{ timezone, ticketNumberPrefix, defaultPriority }` |
| `isActive` | Boolean | Default `true`; inactive organizations block tenant routes |
| `createdBy` | ObjectId → `users` | Creator; becomes `OWNER` membership |
| `createdAt`, `updatedAt` | Date | Mongoose timestamps |

Default settings: `timezone: "UTC"`, `ticketNumberPrefix: "TKT"`, `defaultPriority: "MEDIUM"`.
Indexes: `{ slug: 1 }` unique, `{ createdBy: 1 }`.

### `memberships`

Joins users to organizations and holds the tenant role.

| Field | Type | Notes |
| --- | --- | --- |
| `_id` | ObjectId | Primary key |
| `organizationId` | ObjectId → `organizations` | Tenant scope |
| `userId` | ObjectId → `users` | Member user |
| `role` | String enum | `OWNER`, `ADMIN`, `AGENT`, `CUSTOMER` |
| `isActive` | Boolean | Default `true`; soft-removed memberships are deactivated |
| `departmentIds` | ObjectId[] | Departments the member is assigned to (agent assignments) |
| `deactivatedAt` | Date \| null | Set on deactivation, cleared on reactivation |
| `createdAt`, `updatedAt` | Date | Mongoose timestamps |

Indexes:
- `{ organizationId: 1, userId: 1 }` unique
- `{ userId: 1, isActive: 1 }`
- `{ organizationId: 1, isActive: 1, role: 1 }`
- `{ organizationId: 1, departmentIds: 1, isActive: 1 }`

### `departments`

| Field | Type | Notes |
| --- | --- | --- |
| `_id` | ObjectId | Primary key |
| `organizationId` | ObjectId → `organizations` | Tenant scope |
| `name` | String | 2–80 chars, trimmed |
| `description` | String | Default `''`, max 500 |
| `isActive` | Boolean | Default `true` |
| `createdBy` | ObjectId → `users` | Creator |
| `createdAt`, `updatedAt` | Date | Mongoose timestamps |

Indexes:
- `{ organizationId: 1, name: 1 }` unique with collation `{ locale: "en", strength: 2 }` (case-insensitive duplicate-name protection)
- `{ organizationId: 1, isActive: 1, name: 1 }`

### `categories`

Same shape and indexes as `departments`: `organizationId`, `name` (2–80), `description`, `isActive`, `createdBy`, timestamps.
Indexes:
- `{ organizationId: 1, name: 1 }` unique with collation `{ locale: "en", strength: 2 }`
- `{ organizationId: 1, isActive: 1, name: 1 }`

### `tickets`

| Field | Type | Notes |
| --- | --- | --- |
| `_id` | ObjectId | Primary key |
| `organizationId` | ObjectId → `organizations` | Tenant scope |
| `ticketNumber` | String | Max 32; `PREFIX-000001`, unique per organization |
| `title` | String | 2–200 chars, trimmed |
| `description` | String | 1–10000 chars, trimmed |
| `priority` | String enum | `LOW`, `MEDIUM`, `HIGH`, `URGENT` |
| `status` | String enum | `OPEN`, `IN_PROGRESS`, `RESOLVED`, `CLOSED`, `REOPENED` |
| `departmentId` | ObjectId → `departments` | Must be active and in the same organization |
| `categoryId` | ObjectId → `categories` | Must be active and in the same organization |
| `customerId` | ObjectId → `users` | Active member; customer callers always use their own ID |
| `createdBy` | ObjectId → `users` | Creator (may differ from customer for staff-created tickets) |
| `assignedAgentId` | ObjectId → `users` \| null | Active `OWNER`/`ADMIN`/`AGENT` assigned to the ticket department |
| `tags` | String[] | Lowercased, deduplicated, max 10 tags of 1–30 chars |
| `version` | Number | Optimistic concurrency counter, default `0` |
| `resolvedAt`, `closedAt`, `reopenedAt` | Date \| null | Lifecycle timestamps |
| `deletedAt`, `deletedBy` | Date \| ObjectId \| null | Soft-delete metadata |
| `createdAt`, `updatedAt` | Date | Mongoose timestamps |

Indexes:
- `{ organizationId: 1, ticketNumber: 1 }` unique
- `{ organizationId: 1, deletedAt: 1, status: 1, createdAt: -1 }`
- `{ organizationId: 1, deletedAt: 1, assignedAgentId: 1, status: 1 }`
- `{ organizationId: 1, deletedAt: 1, departmentId: 1, status: 1 }`
- `{ organizationId: 1, deletedAt: 1, customerId: 1, createdAt: -1 }`
- `{ organizationId: 1, deletedAt: 1, categoryId: 1 }`
- `{ organizationId: 1, deletedAt: 1, priority: 1, createdAt: -1 }`
- `{ organizationId: 1, deletedAt: 1, createdAt: -1 }`
- `{ organizationId: 1, title: "text", description: "text", tags: "text" }` named `ticket_text_search`

### `counters`

Atomic per-organization sequence storage for ticket numbers.

| Field | Type | Notes |
| --- | --- | --- |
| `_id` | String | `ticket:<organizationId>` |
| `seq` | Number | Incremented atomically with `$inc` |

Index: default `_id_`. No Mongoose schema or extra indexes.

### `comments`

| Field | Type | Notes |
| --- | --- | --- |
| `_id` | ObjectId | Primary key |
| `organizationId` | ObjectId → `organizations` | Tenant scope |
| `ticketId` | ObjectId → `tickets` | Parent ticket |
| `authorId` | ObjectId → `users` | Author |
| `body` | String | 1–5000 chars, trimmed |
| `isInternal` | Boolean | Default `false`; customers can never create or read internal notes |
| `editedAt` | Date \| null | Set when a comment body is edited |
| `deletedAt`, `deletedBy` | Date \| ObjectId \| null | Soft-delete metadata |
| `createdAt`, `updatedAt` | Date | Mongoose timestamps |

Indexes:
- `{ organizationId: 1, ticketId: 1, deletedAt: 1, createdAt: 1 }`
- `{ organizationId: 1, authorId: 1 }`

### `audit_logs`

Append-only audit trail; the API has no update or delete routes.

| Field | Type | Notes |
| --- | --- | --- |
| `_id` | ObjectId | Primary key |
| `organizationId` | ObjectId → `organizations` | Tenant scope |
| `actorId` | ObjectId → `users` | Actor |
| `action` | String | Dotted action name, max 100 |
| `resourceType` | String | e.g. `ticket`, `organization`, `membership`, `comment` |
| `resourceId` | String | Resource ID |
| `changes` | Object | Before/after or summary metadata |
| `createdAt` | Date | Creation timestamp only (`updatedAt` disabled) |

Action values in the code: `organization.created|updated|status_changed`, `membership.added|reactivated|role_changed|deactivated`, `department.created|updated|status_changed|agents_updated`, `category.created|updated|status_changed`, `ticket.created|updated|assigned|status_changed|deleted|restored`, `comment.moderated_delete`.

Indexes:
- `{ organizationId: 1, createdAt: -1 }`
- `{ organizationId: 1, resourceType: 1, resourceId: 1, createdAt: -1 }`
- `{ organizationId: 1, action: 1, createdAt: -1 }`
- `{ organizationId: 1, actorId: 1, createdAt: -1 }`

## Relationships

- `organizations` 1—N `memberships` N—1 `users`, unique per `(organizationId, userId)`.
- `memberships.departmentIds` references `departments`; department `agentIds` are not stored on the department document—the source of truth is active `OWNER`/`ADMIN`/`AGENT` memberships whose `departmentIds` contains the department ID.
- `tickets` references one department, one category, one customer user, one creator, and optionally one assigned agent, all scoped to the same organization.
- `comments` reference one ticket and one author, scoped to the same organization.
- `audit_logs` reference an organization and actor, with `resourceType`/`resourceId` identifying the changed resource.
- `counters` is keyed by organization ID string.

## Consistency and concurrency

- MongoDB runs standalone, so there are no multi-document transactions. Operations that span documents use unique indexes, atomic single-document operators, compensating cleanup, and explicit ordering:
  - Organization creation inserts the organization, then the owner membership; if membership creation fails, the organization is deleted.
  - Ticket creation retries unique ticket-number conflicts up to five times.
  - Ticket updates use an atomic version filter (`updateOne`) to reject stale writes with `409`.
  - Bulk assignment validates all requested tickets and target department/agent membership first, then issues one `updateMany` over the validated tenant-scoped set.
  - Membership removal deactivates the membership, clears department assignments, clears the matching active organization from the target user's Redis sessions, and audits the change.
- Index synchronization runs through Mongoose model initialization; the verification run confirmed all indexes shown above exist in MongoDB.
