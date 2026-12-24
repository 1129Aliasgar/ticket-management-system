import {
  ORIGIN,
  api,
  check,
  expectError,
  expectOk,
  section,
} from './lib.mjs';

export async function suiteBasics() {
  section('Health, prefix, docs, headers, error envelope');

  const live = await api('GET', '/health/live', {
    csrf: false,
    origin: null,
  });
  check(
    'GET /health/live returns raw 200 {status:ok}',
    live.status === 200 && live.json?.status === 'ok',
    { status: live.status, body: live.json },
  );
  check(
    'health response is not wrapped in success envelope',
    live.json && live.json.success === undefined && live.json.data === undefined,
    live.json,
  );
  check(
    'security headers on health response',
    live.headers.get('x-content-type-options') === 'nosniff' &&
      live.headers.get('x-frame-options') === 'DENY' &&
      live.headers.get('referrer-policy') === 'no-referrer' &&
      live.headers.get('permissions-policy') ===
        'camera=(), microphone=(), geolocation=()' &&
      live.headers.get('x-powered-by') === null,
    {
      contentType: live.headers.get('x-content-type-options'),
      frame: live.headers.get('x-frame-options'),
      referrer: live.headers.get('referrer-policy'),
      permissions: live.headers.get('permissions-policy'),
      poweredBy: live.headers.get('x-powered-by'),
    },
  );

  const ready = await api('GET', '/health/ready', {
    csrf: false,
    origin: null,
  });
  check(
    'GET /health/ready returns raw 200 with mongodb and redis up',
    ready.status === 200 &&
      ready.json?.status === 'ok' &&
      ready.json?.info?.mongodb?.status === 'up' &&
      ready.json?.info?.redis?.status === 'up',
    { status: ready.status, body: ready.json },
  );

  const prefixedHealth = await api('GET', '/api/v1/health/live', {
    csrf: false,
    origin: null,
  });
  expectError('health routes stay outside /api/v1 (404)', prefixedHealth, 404);

  const docs = await api('GET', '/docs', { csrf: false, origin: null });
  check(
    'GET /docs serves Swagger UI HTML',
    docs.status === 200 &&
      docs.headers.get('content-type')?.includes('text/html') &&
      docs.text.includes('swagger-ui'),
    { status: docs.status, contentType: docs.headers.get('content-type') },
  );

  const docsJson = await api('GET', '/docs-json', {
    csrf: false,
    origin: null,
  });
  const doc = docsJson.json;
  check(
    'GET /docs-json returns generated OpenAPI 3 document',
    docsJson.status === 200 &&
      typeof doc?.openapi === 'string' &&
      doc.info?.title === 'ticket API',
    { status: docsJson.status, info: doc?.info },
  );
  const paths = Object.keys(doc?.paths ?? {});
  check(
    'OpenAPI includes all expected business, auth, and health paths',
    [
      '/health/live',
      '/health/ready',
      '/api/v1/auth/register',
      '/api/v1/auth/login',
      '/api/v1/auth/me',
      '/api/v1/auth/logout',
      '/api/v1/auth/change-password',
      '/api/v1/sessions',
      '/api/v1/sessions/{id}',
      '/api/v1/organizations',
      '/api/v1/organizations/{id}',
      '/api/v1/organizations/{id}/status',
      '/api/v1/organizations/{id}/switch',
      '/api/v1/organizations/{id}/members',
      '/api/v1/organizations/{id}/members/{memberId}/role',
      '/api/v1/organizations/{id}/members/{memberId}',
      '/api/v1/departments',
      '/api/v1/departments/{id}',
      '/api/v1/departments/{id}/status',
      '/api/v1/departments/{id}/agents',
      '/api/v1/categories',
      '/api/v1/categories/{id}',
      '/api/v1/categories/{id}/status',
      '/api/v1/tickets',
      '/api/v1/tickets/bulk/assign',
      '/api/v1/tickets/{id}',
      '/api/v1/tickets/{id}/assign',
      '/api/v1/tickets/{id}/status',
      '/api/v1/tickets/{id}/restore',
      '/api/v1/tickets/{id}/comments',
      '/api/v1/comments/{id}',
      '/api/v1/analytics/overview',
      '/api/v1/analytics/agents',
      '/api/v1/analytics/departments',
      '/api/v1/audit-logs',
    ].every((path) => paths.includes(path)),
    { count: paths.length, paths },
  );
  check(
    'OpenAPI defines cookie session security scheme named resolve_sid',
    doc?.components?.securitySchemes?.resolve_sid?.type === 'apiKey' &&
      doc.components.securitySchemes.resolve_sid.in === 'cookie' &&
      doc.components.securitySchemes.resolve_sid.name === 'resolve_sid',
    doc?.components?.securitySchemes,
  );
  const createTicketOp = doc?.paths?.['/api/v1/tickets']?.post;
  check(
    'OpenAPI ticket create documents X-CSRF-Token header and error responses',
    (createTicketOp?.parameters ?? []).some(
      (parameter) =>
        parameter.name === 'X-CSRF-Token' &&
        parameter.in === 'header' &&
        typeof parameter.description === 'string',
    ) &&
      ['400', '401', '403', '404', '409', '429', '500'].every(
        (code) => createTicketOp?.responses?.[code],
      ),
    {
      parameters: createTicketOp?.parameters,
      codes: Object.keys(createTicketOp?.responses ?? {}),
    },
  );
  const createTicketSuccess =
    createTicketOp?.responses?.['201']?.content?.['application/json']?.schema;
  check(
    'OpenAPI wraps success response in the standard envelope schema',
    createTicketSuccess?.type === 'object' &&
      createTicketSuccess?.properties?.success?.type === 'boolean' &&
      createTicketSuccess?.properties?.data &&
      createTicketSuccess?.properties?.requestId &&
      createTicketSuccess?.properties?.statusCode &&
      createTicketSuccess?.properties?.timestamp,
    createTicketSuccess,
  );
  const loginOp = doc?.paths?.['/api/v1/auth/login']?.post;
  check(
    'OpenAPI login and register are CSRF-exempt in docs',
    !(loginOp?.parameters ?? []).some(
      (parameter) => parameter.name === 'X-CSRF-Token',
    ) &&
      !(
        doc?.paths?.['/api/v1/auth/register']?.post?.parameters ?? []
      ).some((parameter) => parameter.name === 'X-CSRF-Token'),
  );
  check(
    'OpenAPI error response schema is registered',
    doc?.components?.schemas?.ErrorResponse?.properties?.success?.example ===
      false &&
      doc.components.schemas.ErrorResponse.properties.message &&
      doc.components.schemas.ErrorResponse.properties.requestId,
  );
  check(
    'OpenAPI documents paginated list response schemas',
    [
      ['/api/v1/tickets', 'TicketListResponseDto', 'TicketResponseDto'],
      [
        '/api/v1/tickets/{id}/comments',
        'CommentListResponseDto',
        'CommentResponseDto',
      ],
      ['/api/v1/audit-logs', 'AuditLogListResponseDto', 'AuditLogResponseDto'],
    ].every(([path, listSchema, itemSchema]) => {
      const dataSchema =
        doc?.paths?.[path]?.get?.responses?.['200']?.content?.[
          'application/json'
        ]?.schema?.properties?.data;
      const list = doc?.components?.schemas?.[listSchema];
      const itemRef = list?.properties?.items?.items?.$ref ?? '';
      return (
        dataSchema?.$ref === `#/components/schemas/${listSchema}` &&
        itemRef === `#/components/schemas/${itemSchema}` &&
        ['page', 'limit', 'total', 'totalPages', 'hasNextPage', 'hasPreviousPage'].every(
          (field) => Boolean(list?.properties?.[field]),
        )
      );
    }),
    Object.keys(doc?.components?.schemas ?? {}).filter((name) =>
      name.endsWith('ListResponseDto'),
    ),
  );
  const docsYaml = await api('GET', '/docs-yaml', {
    csrf: false,
    origin: null,
  });
  check(
    'GET /docs-yaml serves YAML OpenAPI',
    docsYaml.status === 200 && docsYaml.text.includes('openapi:'),
    { status: docsYaml.status },
  );

  const unknown = await api('GET', '/api/v1/does-not-exist', {
    csrf: false,
    origin: null,
  });
  expectError('unknown route returns error envelope with 404', unknown, 404);
  check(
    'error envelope includes request path and requestId',
    unknown.json?.path === '/api/v1/does-not-exist' &&
      /^[0-9a-f-]{36}$/i.test(unknown.json?.requestId ?? '') &&
      !Number.isNaN(Date.parse(unknown.json?.timestamp ?? '')),
    unknown.json,
  );

  const badJson = await api('POST', '/api/v1/auth/register', {
    body: '{"name": "x", ',
    csrf: false,
    sendCookie: false,
  });
  expectError('malformed JSON body returns 400 envelope', badJson, 400);

  const healthCors = await api('OPTIONS', '/api/v1/tickets', {
    csrf: false,
    origin: ORIGIN,
    headers: {
      'Access-Control-Request-Method': 'GET',
      'Access-Control-Request-Headers': 'content-type,x-csrf-token',
    },
  });
  check(
    'CORS preflight allows configured origin with credentials',
    healthCors.status === 204 &&
      healthCors.headers.get('access-control-allow-origin') === ORIGIN &&
      healthCors.headers.get('access-control-allow-credentials') === 'true' &&
      (healthCors.headers.get('access-control-allow-headers') ?? '')
        .toLowerCase()
        .includes('x-csrf-token'),
    {
      status: healthCors.status,
      origin: healthCors.headers.get('access-control-allow-origin'),
      credentials: healthCors.headers.get('access-control-allow-credentials'),
      headers: healthCors.headers.get('access-control-allow-headers'),
    },
  );
}
