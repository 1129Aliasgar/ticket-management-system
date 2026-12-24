# RBAC and Access Control

Authorization is organization-membership based. A user's role is stored on the active `membership` for the organization selected in their Redis session, so role changes and member deactivation take effect on the next request without changing the account itself.

Roles: `OWNER`, `ADMIN`, `AGENT`, `CUSTOMER`.

## Role capability map

`src/common/authz/roles.ts` defines the permission set used by declarative guards:

| Permission | OWNER | ADMIN | AGENT | CUSTOMER |
| --- | :---: | :---: | :---: | :---: |
| `organization:read` | ✅ | ✅ | ✅ | ✅ |
| `organization:update` | ✅ | ✅ | — | — |
| `organization:status` | ✅ | — | — | — |
| `membership:list` | ✅ | ✅ | ✅ | — |
| `membership:manage` | ✅ | ✅ | — | — |
| `department:read` | ✅ | ✅ | ✅ | ✅ |
| `department:manage` | ✅ | ✅ | — | — |
| `category:read` | ✅ | ✅ | ✅ | ✅ |
| `category:manage` | ✅ | ✅ | — | — |
| `ticket:read` | ✅ | ✅ | ✅ | ✅ |
| `ticket:create` | ✅ | ✅ | ✅ | ✅ |
| `ticket:update` | ✅ | ✅ | ✅ | — |
| `ticket:assign` | ✅ | ✅ | ✅ | — |
| `ticket:delete` | ✅ | ✅ | — | — |
| `ticket:restore` | ✅ | ✅ | — | — |
| `comment:read` | ✅ | ✅ | ✅ | ✅ |
| `comment:create` | ✅ | ✅ | ✅ | ✅ |
| `comment:moderate` | ✅ | ✅ | — | — |
| `analytics:read` | ✅ | ✅ | ✅ | — |
| `audit:read` | ✅ | ✅ | — | — |

`OWNER` has every permission; `ADMIN` has every permission except `organization:status`. Some organization and membership routes enforce role checks directly in their services rather than through a `@Permissions` decorator; the effective access rules below are authoritative.

## Effective endpoint access

### Authentication and sessions

| Endpoint | Access |
| --- | --- |
| `POST /api/v1/auth/register`, `POST /api/v1/auth/login` | Public (no session required; see CSRF notes) |
| `GET /api/v1/auth/me`, `POST /api/v1/auth/logout`, `PATCH /api/v1/auth/change-password` | Any authenticated active user |
| `GET /api/v1/sessions`, `DELETE /api/v1/sessions/:id`, `DELETE /api/v1/sessions` | Any authenticated active user; session operations are restricted to sessions owned by that user |

### Organizations

| Endpoint | Access and constraints |
| --- | --- |
| `POST /api/v1/organizations` | Any authenticated user; caller becomes `OWNER` of the new organization |
| `GET /api/v1/organizations` | Any authenticated user; returns organizations with an active membership |
| `GET /api/v1/organizations/:id` | Any active member (any role); organization may be inactive |
| `PATCH /api/v1/organizations/:id` | `OWNER` or `ADMIN`; organization must be active |
| `PATCH /api/v1/organizations/:id/status` | `OWNER` only; allowed even when inactive so an owner can reactivate |
| `POST /api/v1/organizations/:id/switch` | Any active member; organization must be active |

### Organization members

| Endpoint | Access and constraints |
| --- | --- |
| `GET /api/v1/organizations/:id/members` | `OWNER`, `ADMIN`, `AGENT`; `includeInactive=true` is `OWNER`/`ADMIN` only |
| `POST /api/v1/organizations/:id/members` | `OWNER` or `ADMIN`; active organization and active target user required. Owners may add any role; admins may add only `AGENT` or `CUSTOMER`. Re-adding a deactivated member reactivates the membership with the supplied role and clears department assignments. |
| `PATCH /api/v1/organizations/:id/members/:memberId/role` | `OWNER` or `ADMIN`; not self. Admins can only manage `AGENT`/`CUSTOMER` targets and switch roles between `AGENT` and `CUSTOMER`. Owners can manage any non-self member; the last active `OWNER` cannot be demoted. Changing a role to `CUSTOMER` clears `departmentIds`. |
| `DELETE /api/v1/organizations/:id/members/:memberId` | `OWNER` or `ADMIN`; not self. Admins cannot remove owners/admins; the last active owner cannot be removed. Deactivation clears `departmentIds`, clears that organization from the target user's Redis sessions, and is audited. |

### Departments and categories

| Endpoint | Access and constraints |
| --- | --- |
| `GET /api/v1/departments`, `GET /api/v1/departments/:id` | Any role; `includeInactive=true` is rejected for `CUSTOMER`; inactive items return `404` to customers |
| `POST/PATCH /api/v1/departments`, `PATCH /api/v1/departments/:id/status`, `PATCH /api/v1/departments/:id/agents` | `OWNER` or `ADMIN`; agent IDs must be active members with role `OWNER`/`ADMIN`/`AGENT` |
| `GET /api/v1/categories`, `GET /api/v1/categories/:id` | Any role; `includeInactive=true` is rejected for `CUSTOMER`; inactive items return `404` to customers |
| `POST/PATCH /api/v1/categories`, `PATCH /api/v1/categories/:id/status` | `OWNER` or `ADMIN` |

### Tickets

| Endpoint | Access and constraints |
| --- | --- |
| `POST /api/v1/tickets` | All roles. `CUSTOMER` always creates for themselves and cannot set `assignedAgentId`; staff may specify an active customer member and assign an eligible agent. Active department/category required. |
| `GET /api/v1/tickets` | All roles. `CUSTOMER` results are always restricted to their own tickets and cannot request another customer's `customerId`; `includeDeleted=true` is `OWNER`/`ADMIN` only. |
| `GET /api/v1/tickets/:id` | All roles; `CUSTOMER` receives `404` for other customers' tickets; soft-deleted tickets are hidden |
| `PATCH /api/v1/tickets/:id` | `OWNER`, `ADMIN`, `AGENT`; requires current `version`; department/category must be active; department changes revalidate assigned agent department membership |
| `PATCH /api/v1/tickets/:id/assign` | `OWNER`, `ADMIN`, `AGENT`; requires current `version`; target agent must be an active `OWNER`/`ADMIN`/`AGENT` assigned to the ticket's active department, or `null` to unassign |
| `PATCH /api/v1/tickets/:id/status` | `OWNER`, `ADMIN`, `AGENT`; requires current `version`; transitions must follow the lifecycle table |
| `DELETE /api/v1/tickets/:id` | `OWNER` or `ADMIN`; soft delete with audit record |
| `PATCH /api/v1/tickets/:id/restore` | `OWNER` or `ADMIN`; only soft-deleted tickets can be restored |
| `PATCH /api/v1/tickets/bulk/assign` | `OWNER`, `ADMIN`, `AGENT`; 1–100 unique ticket IDs; all tickets and target department/agent membership validated before one update; no per-ticket version check |

### Comments

| Endpoint | Access and constraints |
| --- | --- |
| `POST /api/v1/tickets/:id/comments` | All roles. `CUSTOMER` can comment only on their own ticket and cannot set `isInternal=true` (`403`). Staff can create public comments or internal notes. |
| `GET /api/v1/tickets/:id/comments` | All roles. `CUSTOMER` can list only their own ticket and never receives internal notes. |
| `PATCH /api/v1/comments/:id` | All roles, author only. `CUSTOMER` cannot see or edit internal notes (`404`). |
| `DELETE /api/v1/comments/:id` | All roles; author may delete their own comment. `OWNER`/`ADMIN` may also delete another user's visible comment as moderation; moderation deletion is audited. Agents and customers cannot delete others' comments. Customers never see internal notes. |

### Analytics and audit

| Endpoint | Access |
| --- | --- |
| `GET /api/v1/analytics/overview`, `/agents`, `/departments` | `OWNER`, `ADMIN`, `AGENT` |
| `GET /api/v1/audit-logs` | `OWNER`, `ADMIN` (read-only; no write endpoints exist) |

### Health and docs

| Endpoint | Access |
| --- | --- |
| `GET /health/live`, `GET /health/ready` | Public, outside `/api/v1`, no response envelope, throttling skipped |
| `GET /docs`, `/docs-json`, `/docs-yaml` | Public when `SWAGGER_ENABLED=true` |

## Tenant resolution and enforcement

For tenant-scoped routes (`@RequireOrganization()`), `AuthGuard` takes the organization ID from the Redis session, confirms an active membership for the user, and confirms the organization is active. Services pass the actor's `organizationId` into every repository query/update. Missing membership, inactive organization, or insufficient role returns `403`; inaccessible resources generally return `404` to avoid leaking cross-tenant existence.

## Customer-specific isolation

- Ticket list/get/update/comment access is scoped by `customerId === actor.userId` for `CUSTOMER`; other tickets return `404` (list filters automatically).
- Internal notes are filtered from customer listings and return `404` when accessed directly by ID.
- Customers cannot create internal notes, assign agents, delete/restore tickets, manage catalog records, access analytics, or read audit logs.
