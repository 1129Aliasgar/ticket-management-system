import {
  api,
  check,
  expectError,
  expectOk,
  section,
} from './lib.mjs';

const HEX24 = /^[0-9a-f]{24}$/i;

export async function suiteAudit(ctx) {
  const { accounts, sessions, orgs } = ctx;
  const owner = sessions.owner;
  const admin = sessions.admin;
  const agent = sessions.agent;
  const customer = sessions.customer;
  const orgA = orgs.a;
  const orgB = orgs.b;

  section('Audit log authorization');

  const ownerLogs = await api('GET', '/api/v1/audit-logs?limit=100', {
    user: owner,
  });
  expectOk('OWNER lists audit logs -> 200', ownerLogs);
  const items = ownerLogs.data?.items ?? [];
  const baseTotal = ownerLogs.data?.total ?? 0;
  check(
    'audit list is paginated and non-empty',
    Array.isArray(items) &&
      items.length > 0 &&
      baseTotal >= items.length &&
      ownerLogs.data?.page === 1 &&
      ownerLogs.data?.limit === 100 &&
      ownerLogs.data?.totalPages === Math.ceil(baseTotal / 100) &&
      ownerLogs.data?.hasNextPage === false &&
      ownerLogs.data?.hasPreviousPage === false,
    ownerLogs.data,
  );
  check(
    'audit entries expose safe expected fields and belong to organization A',
    items.every(
      (entry) =>
        HEX24.test(entry.id) &&
        entry.organizationId === orgA.id &&
        HEX24.test(entry.actorId) &&
        typeof entry.action === 'string' &&
        entry.action.length > 0 &&
        typeof entry.resourceType === 'string' &&
        typeof entry.resourceId === 'string' &&
        typeof entry.changes === 'object' &&
        entry.changes !== null &&
        !Number.isNaN(Date.parse(entry.createdAt)) &&
        entry.passwordHash === undefined &&
        entry.__v === undefined,
    ),
    items.slice(0, 3),
  );

  const adminLogs = await api('GET', '/api/v1/audit-logs?limit=5', {
    user: admin,
  });
  expectOk('ADMIN lists audit logs -> 200', adminLogs);
  check(
    'admin audit pagination limit=5 returns five records and next page flag',
    adminLogs.data?.items?.length === 5 &&
      adminLogs.data?.limit === 5 &&
      adminLogs.data?.hasNextPage === true &&
      adminLogs.data?.total === baseTotal,
    adminLogs.data,
  );

  const agentLogs = await api('GET', '/api/v1/audit-logs', { user: agent });
  expectError('AGENT cannot list audit logs -> 403', agentLogs, 403);

  const customerLogs = await api('GET', '/api/v1/audit-logs', {
    user: customer,
  });
  expectError('CUSTOMER cannot list audit logs -> 403', customerLogs, 403);

  const outsiderLogs = await api('GET', '/api/v1/audit-logs', {
    user: sessions.outsider,
  });
  expectError('outsider AGENT cannot list org B audit logs -> 403', outsiderLogs, 403);

  section('Audit filters and pagination');

  const ticketCreated = await api(
    'GET',
    '/api/v1/audit-logs?action=ticket.created&limit=100',
    { user: owner },
  );
  expectOk('filter audit logs by action=ticket.created -> 200', ticketCreated);
  check(
    'ticket.created filter returns exactly 6 ticket creations matching ACM-000001..6',
    ticketCreated.data?.total === 6 &&
      ticketCreated.data.items.length === 6 &&
      ticketCreated.data.items.every(
        (entry) =>
          entry.action === 'ticket.created' &&
          entry.resourceType === 'ticket' &&
          typeof entry.changes.ticketNumber === 'string' &&
          entry.changes.ticketNumber.startsWith('ACM-'),
      ) &&
      new Set(ticketCreated.data.items.map((entry) => entry.changes.ticketNumber))
        .size === 6,
    ticketCreated.data,
  );

  const moderated = await api(
    'GET',
    '/api/v1/audit-logs?resourceType=comment&action=comment.moderated_delete&limit=100',
    { user: owner },
  );
  expectOk(
    'filter audit logs by resourceType=comment action=comment.moderated_delete -> 200',
    moderated,
  );
  const moderatedIds = (moderated.data?.items ?? []).map(
    (entry) => entry.resourceId,
  );
  check(
    'comment moderation filter includes both admin-moderated comment ids',
    moderated.data?.total === 2 &&
      moderated.data.items.length === 2 &&
      moderatedIds.includes(ctx.comments.pubAgent.id) &&
      moderatedIds.includes(ctx.comments.pubCustomer2.id) &&
      moderated.data.items.every(
        (entry) =>
          entry.actorId === accounts.admin.id &&
          entry.resourceType === 'comment' &&
          entry.action === 'comment.moderated_delete' &&
          typeof entry.changes.ticketId === 'string' &&
          typeof entry.changes.authorId === 'string',
      ),
    moderated.data,
  );

  const byResource = await api(
    'GET',
    `/api/v1/audit-logs?resourceType=ticket&resourceId=${ctx.tickets.t1.id}&limit=100`,
    { user: owner },
  );
  expectOk('filter audit logs by ticket resourceId -> 200', byResource);
  check(
    'ticket 1 audit trail is non-empty and every entry matches ticket 1',
    byResource.data?.total >= 10 &&
      byResource.data.items.every(
        (entry) =>
          entry.resourceType === 'ticket' &&
          entry.resourceId === ctx.tickets.t1.id,
      ) &&
      ['ticket.created', 'ticket.updated', 'ticket.assigned', 'ticket.status_changed'].every(
        (action) =>
          byResource.data.items.some((entry) => entry.action === action),
      ),
    {
      total: byResource.data?.total,
      actions: byResource.data?.items?.map((entry) => entry.action),
    },
  );

  const byActor = await api(
    'GET',
    `/api/v1/audit-logs?actorId=${accounts.admin.id}&resourceType=ticket&limit=100`,
    { user: owner },
  );
  expectOk('filter audit logs by actorId + resourceType=ticket -> 200', byActor);
  check(
    'admin ticket audit entries all match actor and include status/delete/restore actions',
    byActor.data?.total >= 4 &&
      byActor.data.items.every(
        (entry) =>
          entry.actorId === accounts.admin.id &&
          entry.resourceType === 'ticket',
      ) &&
      ['ticket.status_changed', 'ticket.deleted', 'ticket.restored'].every(
        (action) =>
          byActor.data.items.some((entry) => entry.action === action),
      ),
    {
      total: byActor.data?.total,
      actions: [...new Set(byActor.data?.items?.map((entry) => entry.action))],
    },
  );

  const now = Date.now();
  const fromIso = new Date(now - 60 * 60 * 1000).toISOString();
  const toIso = new Date(now + 60 * 1000).toISOString();
  const inRange = await api(
    'GET',
    `/api/v1/audit-logs?from=${encodeURIComponent(fromIso)}&to=${encodeURIComponent(toIso)}&limit=100`,
    { user: owner },
  );
  expectOk('filter audit logs by from/to range -> 200', inRange);
  check(
    'recent from/to range returns all audit entries',
    inRange.data?.total === baseTotal,
    { expected: baseTotal, actual: inRange.data?.total },
  );

  const futureRange = await api(
    'GET',
    '/api/v1/audit-logs?from=2099-01-01T00:00:00.000Z',
    { user: owner },
  );
  check(
    'future from filter returns zero entries',
    futureRange.status === 200 && futureRange.data?.total === 0,
    futureRange.data,
  );

  const pastRange = await api(
    'GET',
    '/api/v1/audit-logs?to=2000-01-01T00:00:00.000Z',
    { user: owner },
  );
  check(
    'past to filter returns zero entries',
    pastRange.status === 200 && pastRange.data?.total === 0,
    pastRange.data,
  );

  const invalidDate = await api('GET', '/api/v1/audit-logs?from=not-a-date', {
    user: owner,
  });
  expectError('invalid from date -> 400', invalidDate, 400);

  const invalidActor = await api('GET', '/api/v1/audit-logs?actorId=nope', {
    user: owner,
  });
  expectError('invalid actorId filter -> 400', invalidActor, 400);

  const invalidLimit = await api('GET', '/api/v1/audit-logs?limit=101', {
    user: owner,
  });
  expectError('audit limit over max -> 400', invalidLimit, 400);

  const unknownFilter = await api(
    'GET',
    '/api/v1/audit-logs?unknownField=value',
    { user: owner },
  );
  expectError('unknown audit query param rejected -> 400', unknownFilter, 400);

  const page1 = await api('GET', '/api/v1/audit-logs?page=1&limit=5', {
    user: owner,
  });
  const page2 = await api('GET', '/api/v1/audit-logs?page=2&limit=5', {
    user: owner,
  });
  check(
    'audit pagination page 1 and page 2 return distinct ordered entries',
    page1.data?.items?.length === 5 &&
      page2.data?.items?.length === 5 &&
      page1.data.total === baseTotal &&
      page2.data.total === baseTotal &&
      page1.data.totalPages === Math.ceil(baseTotal / 5) &&
      page1.data.hasNextPage === true &&
      page1.data.hasPreviousPage === false &&
      page2.data.hasNextPage === true &&
      page2.data.hasPreviousPage === true &&
      page1.data.items.every(
        (entry) => !page2.data.items.some((other) => other.id === entry.id),
      ) &&
      Date.parse(page1.data.items[4].createdAt) >=
        Date.parse(page2.data.items[0].createdAt),
    {
      page1: page1.data?.items?.map((entry) => entry.id),
      page2: page2.data?.items?.map((entry) => entry.id),
      totalPages: page1.data?.totalPages,
    },
  );

  const lastPage = await api(
    'GET',
    `/api/v1/audit-logs?page=${Math.ceil(baseTotal / 5)}&limit=5`,
    { user: owner },
  );
  check(
    'last audit page has no next page',
    lastPage.status === 200 &&
      lastPage.data?.hasNextPage === false &&
      lastPage.data?.hasPreviousPage === true &&
      lastPage.data.items.length === baseTotal - (Math.ceil(baseTotal / 5) - 1) * 5,
    lastPage.data,
  );

  section('Audit log immutability endpoints');

  const sampleAuditId = items[0].id;
  const postAudit = await api('POST', '/api/v1/audit-logs', {
    user: owner,
    body: { action: 'forged.action' },
  });
  expectError('POST /audit-logs has no write endpoint -> 404', postAudit, 404);

  const patchAudit = await api('PATCH', `/api/v1/audit-logs/${sampleAuditId}`, {
    user: owner,
    body: { action: 'tampered.action' },
  });
  expectError('PATCH /audit-logs/:id has no update endpoint -> 404', patchAudit, 404);

  const deleteAudit = await api(
    'DELETE',
    `/api/v1/audit-logs/${sampleAuditId}`,
    { user: owner },
  );
  expectError('DELETE /audit-logs/:id has no delete endpoint -> 404', deleteAudit, 404);

  const deleteCollection = await api('DELETE', '/api/v1/audit-logs', {
    user: owner,
  });
  expectError('DELETE /audit-logs has no delete endpoint -> 404', deleteCollection, 404);

  const unchanged = await api(
    'GET',
    `/api/v1/audit-logs?resourceId=${ctx.tickets.t1.id}&resourceType=ticket&limit=100`,
    { user: owner },
  );
  check(
    'audit entries remain readable and unchanged after attempted mutations',
    unchanged.data?.total === byResource.data?.total &&
      unchanged.data?.items?.[0]?.id === byResource.data?.items?.[0]?.id,
    { before: byResource.data?.total, after: unchanged.data?.total },
  );

  section('Audit tenant isolation in organization B');

  const switchB = await api(
    'POST',
    `/api/v1/organizations/${orgB.id}/switch`,
    { user: owner },
  );
  expectOk('owner switches active organization to B for audit isolation -> 200', switchB);

  const orgBLogs = await api('GET', '/api/v1/audit-logs?limit=100', {
    user: owner,
  });
  expectOk('OWNER lists organization B audit logs -> 200', orgBLogs);
  const orgBItems = orgBLogs.data?.items ?? [];
  check(
    'organization B audit log contains only its own creation and member addition',
    orgBLogs.data?.total === 2 &&
      orgBItems.length === 2 &&
      orgBItems.every((entry) => entry.organizationId === orgB.id) &&
      orgBItems.some((entry) =>
        entry.action === 'membership.added' &&
        entry.resourceId === ctx.members.outsiderB.id,
      ) &&
      orgBItems.some(
        (entry) =>
          entry.action === 'organization.created' && entry.resourceId === orgB.id,
      ) &&
      !orgBItems.some((entry) =>
        items.some((orgAEntry) => orgAEntry.id === entry.id),
      ),
    orgBLogs.data,
  );

  const orgBTickets = await api(
    'GET',
    '/api/v1/audit-logs?resourceType=ticket&limit=100',
    { user: owner },
  );
  check(
    'organization B audit log has no ticket audit records from organization A',
    orgBTickets.status === 200 && orgBTickets.data?.total === 0,
    orgBTickets.data,
  );

  const switchBack = await api(
    'POST',
    `/api/v1/organizations/${orgA.id}/switch`,
    { user: owner },
  );
  expectOk('owner switches active organization back to A -> 200', switchBack);
  const ownerBackA = await api('GET', '/api/v1/auth/me', { user: owner });
  check(
    'owner session active organization restored to A',
    ownerBackA.data?.activeOrganizationId === orgA.id,
    ownerBackA.data,
  );
}
