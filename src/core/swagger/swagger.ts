import type { INestApplication } from '@nestjs/common';
import {
  DocumentBuilder,
  SwaggerModule,
  type OpenAPIObject,
} from '@nestjs/swagger';

type OperationLike = {
  parameters?: Array<Record<string, unknown>>;
  responses?: Record<
    string,
    {
      description?: string;
      content?: Record<string, { schema?: unknown }>;
    }
  >;
  security?: unknown[];
};

const HTTP_METHODS = ['get', 'post', 'put', 'patch', 'delete'] as const;
const CSRF_EXEMPT_PATHS = new Set([
  '/api/v1/auth/register',
  '/api/v1/auth/login',
]);

const DEFAULT_ERROR_RESPONSES: Record<string, string> = {
  '400': 'Bad request or validation error',
  '401': 'Missing, invalid, or expired session',
  '403': 'Insufficient permissions, inactive organization, CSRF failure, or disallowed origin',
  '404': 'Resource not found',
  '409': 'Conflict, duplicate resource, or stale ticket version',
  '429': 'Rate limit exceeded',
  '500': 'Internal server error',
};

const ERROR_RESPONSE_SCHEMA = {
  type: 'object',
  required: ['success', 'statusCode', 'message', 'error', 'path', 'timestamp'],
  properties: {
    success: { type: 'boolean', example: false },
    statusCode: { type: 'integer', example: 400 },
    message: {
      oneOf: [
        { type: 'string' },
        { type: 'array', items: { type: 'string' } },
      ],
    },
    error: { type: 'string', example: 'Bad Request' },
    requestId: { type: 'string', format: 'uuid' },
    path: { type: 'string', example: '/api/v1/tickets' },
    timestamp: { type: 'string', format: 'date-time' },
  },
};

export function enhanceOpenApiDocument(document: OpenAPIObject): void {
  document.components ??= {};
  document.components.schemas ??= {};
  document.components.schemas.ErrorResponse = ERROR_RESPONSE_SCHEMA;

  const paths = document.paths as Record<
    string,
    Record<string, OperationLike | undefined>
  >;

  for (const [path, pathItem] of Object.entries(paths)) {
    if (!pathItem || typeof pathItem !== 'object') {
      continue;
    }

    for (const method of HTTP_METHODS) {
      const operation = pathItem[method];

      if (!operation) {
        continue;
      }

      if (path.startsWith('/health')) {
        continue;
      }

      if (method !== 'get' && !CSRF_EXEMPT_PATHS.has(path)) {
        operation.parameters ??= [];

        if (
          !operation.parameters.some(
            (parameter) => parameter.name === 'X-CSRF-Token',
          )
        ) {
          operation.parameters.push({
            name: 'X-CSRF-Token',
            in: 'header',
            required: false,
            description:
              'Session-bound CSRF token returned by login, GET /auth/me, and change-password. Required on every POST/PATCH/PUT/DELETE request that carries a valid session cookie.',
            schema: { type: 'string' },
          });
        }
      }

      operation.responses ??= {};

      for (const [status, response] of Object.entries(operation.responses)) {
        if (!/^2\d\d$/.test(status) || status === '204' || !response) {
          continue;
        }

        const media = response.content?.['application/json'];

        if (!media) {
          continue;
        }

        const inner = media.schema ?? {};

        media.schema = {
          type: 'object',
          required: ['success', 'statusCode', 'data', 'timestamp'],
          properties: {
            success: { type: 'boolean', example: true },
            statusCode: { type: 'integer', example: Number(status) },
            data: inner,
            requestId: { type: 'string', format: 'uuid' },
            timestamp: { type: 'string', format: 'date-time' },
          },
        };
      }

      for (const [status, description] of Object.entries(
        DEFAULT_ERROR_RESPONSES,
      )) {
        if (!operation.responses[status]) {
          operation.responses[status] = {
            description,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ErrorResponse' },
              },
            },
          };
        }
      }
    }
  }
}

export function setupSwagger(
  app: INestApplication,
  sessionCookieName: string,
): void {
  const config = new DocumentBuilder()
    .setTitle('ticket API')
    .setDescription(
      [
        'Multi-tenant helpdesk / ticket management backend (modular monolith on NestJS + native Node HTTP adapter).',
        '',
        '**Base path:** all business endpoints live under `/api/v1`. Health checks stay at `/health/live` and `/health/ready`.',
        '',
        '**Authentication:** server-side sessions stored in Redis. Login sets an HttpOnly session cookie (`' +
          sessionCookieName +
          '`; SameSite configurable, Secure in production). No JWT or refresh tokens are issued.',
        '',
        '**Sessions:** session IDs rotate on login and password change. Logout destroys the current session. `GET /sessions`, `DELETE /sessions/:id`, and `DELETE /sessions` list and revoke sessions. Session expiration is enforced by Redis TTL.',
        '',
        '**CSRF:** every unsafe request (POST/PATCH/PUT/DELETE) carrying a valid session cookie must send the session-bound `X-CSRF-Token` header (returned by login and `GET /auth/me`). Requests with an `Origin` (or `Referer`) header are validated against `CORS_ORIGINS`.',
        '',
        '**Envelope:** success responses are `{ success: true, statusCode, data, requestId, timestamp }`; errors are `{ success: false, statusCode, message, error, requestId, path, timestamp }`.',
        '',
        '**Pagination / filtering:** paginated endpoints accept `page` (default 1) and `limit` (default 20, max 100) and return `{ items, page, limit, total, totalPages, hasNextPage, hasPreviousPage }`. Tickets support status, priority, department, category, assignee, customer, tag, ticketNumber, date/soft-delete filters, `search` full-text search, `sortBy`, and `sortOrder`.',
        '',
        '**Authorization (RBAC):** roles belong to organization memberships: OWNER, ADMIN, AGENT, CUSTOMER. OWNER manages everything including organization status and member roles. ADMIN manages organization settings, departments, categories, members (except owners/admins), tickets, and audit logs. AGENT handles tickets, assignments, public/internal comments, and analytics. CUSTOMER can view the organization and its active catalog, create and view only their own tickets, and write public comments; internal notes are never exposed to customers. Tenant-scoped routes always use the active organization stored in the Redis session and verify active membership on every request.',
      ].join('\n'),
    )
    .setVersion('1.0')
    .addCookieAuth(sessionCookieName, undefined, 'resolve_sid')
    .addTag('Health', 'Liveness and readiness probes (outside /api/v1)')
    .addTag('Authentication', 'Registration, login, logout, current user, password')
    .addTag('Sessions', 'Active session listing and revocation')
    .addTag('Organizations', 'Organization management and active organization switching')
    .addTag('Organization members', 'Membership and role management')
    .addTag('Departments', 'Organization departments and agent assignment')
    .addTag('Categories', 'Organization ticket categories')
    .addTag('Tickets', 'Ticket lifecycle, assignment, search, soft delete, restore')
    .addTag('Comments', 'Public comments and internal notes')
    .addTag('Analytics', 'Aggregation-based, tenant-scoped analytics')
    .addTag('Audit logs', 'Read-only audit trail')
    .build();

  const documentFactory = (): OpenAPIObject => {
    const document = SwaggerModule.createDocument(app, config);
    enhanceOpenApiDocument(document);
    return document;
  };

  SwaggerModule.setup('docs', app, documentFactory, {
    jsonDocumentUrl: 'docs-json',
    yamlDocumentUrl: 'docs-yaml',
    customSiteTitle: 'ticket API documentation',
  });
}
