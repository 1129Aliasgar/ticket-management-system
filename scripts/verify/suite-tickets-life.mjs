import {
  api,
  check,
  expectError,
  expectOk,
  section,
} from './lib.mjs';

const MISSING_ID = '000000000000000000000000';

export async function suiteTicketsLife(ctx) {
  const { accounts, sessions, depts, cats } = ctx;
  const owner = sessions.owner;
  const admin = sessions.admin;
  const agent = sessions.agent;
  const customer = sessions.customer;
  const customer2 = sessions.customer2;

  section('Ticket status lifecycle and transitions');

  let t1 = ctx.tickets.t1;
  check(
    'ticket 1 starts lifecycle section at OPEN version 9',
    t1.status === 'OPEN' && t1.version === 9,
    { status: t1.status, version: t1.version },
  );

  const sameStatus = await api('PATCH', `/api/v1/tickets/${t1.id}/status`, {
    user: agent,
    body: { status: 'OPEN', version: t1.version },
  });
  expectError(
    'changing status to the current status -> 400',
    sameStatus,
    400,
    'already in status',
  );

  const bogusStatus = await api('PATCH', `/api/v1/tickets/${t1.id}/status`, {
    user: agent,
    body: { status: 'BOGUS', version: t1.version },
  });
  expectError('status change with invalid enum -> 400', bogusStatus, 400);

  const noStatusVersion = await api(
    'PATCH',
    `/api/v1/tickets/${t1.id}/status`,
    { user: agent, body: { status: 'IN_PROGRESS' } },
  );
  expectError('status change without version -> 400', noStatusVersion, 400);

  const staleStatus = await api(
    'PATCH',
    `/api/v1/tickets/${t1.id}/status`,
    { user: agent, body: { status: 'IN_PROGRESS', version: 8 } },
  );
  expectError('stale version status change -> 409', staleStatus, 409);

  const inProgress = await api(
    'PATCH',
    `/api/v1/tickets/${t1.id}/status`,
    { user: agent, body: { status: 'IN_PROGRESS', version: 9 } },
  );
  expectOk('OPEN -> IN_PROGRESS -> 200', inProgress);
  check(
    'ticket 1 IN_PROGRESS at version 10 with no resolution timestamps yet',
    inProgress.data?.status === 'IN_PROGRESS' &&
      inProgress.data?.version === 10 &&
      inProgress.data?.resolvedAt === null &&
      inProgress.data?.closedAt === null &&
      inProgress.data?.reopenedAt === null,
    inProgress.data,
  );
  t1 = inProgress.data;

  const sameInProgress = await api(
    'PATCH',
    `/api/v1/tickets/${t1.id}/status`,
    { user: agent, body: { status: 'IN_PROGRESS', version: t1.version } },
  );
  expectError(
    'IN_PROGRESS -> IN_PROGRESS rejected -> 400',
    sameInProgress,
    400,
    'already in status',
  );

  const invalidInProgressToReopened = await api(
    'PATCH',
    `/api/v1/tickets/${t1.id}/status`,
    { user: agent, body: { status: 'REOPENED', version: t1.version } },
  );
  expectError(
    'IN_PROGRESS -> REOPENED invalid transition -> 400',
    invalidInProgressToReopened,
    400,
    'Invalid status transition',
  );

  const staleInProgress = await api(
    'PATCH',
    `/api/v1/tickets/${t1.id}/status`,
    { user: agent, body: { status: 'RESOLVED', version: 9 } },
  );
  expectError(
    'stale version on IN_PROGRESS -> RESOLVED -> 409',
    staleInProgress,
    409,
  );

  const resolved = await api(
    'PATCH',
    `/api/v1/tickets/${t1.id}/status`,
    { user: agent, body: { status: 'RESOLVED', version: 10 } },
  );
  expectOk('IN_PROGRESS -> RESOLVED -> 200', resolved);
  check(
    'RESOLVED sets resolvedAt, clears closedAt, version 11',
    resolved.data?.status === 'RESOLVED' &&
      resolved.data?.version === 11 &&
      resolved.data?.resolvedAt !== null &&
      resolved.data?.closedAt === null,
    resolved.data,
  );
  t1 = resolved.data;

  const invalidResolvedToProgress = await api(
    'PATCH',
    `/api/v1/tickets/${t1.id}/status`,
    { user: agent, body: { status: 'IN_PROGRESS', version: t1.version } },
  );
  expectError(
    'RESOLVED -> IN_PROGRESS invalid transition -> 400',
    invalidResolvedToProgress,
    400,
    'Invalid status transition',
  );

  const reopened = await api(
    'PATCH',
    `/api/v1/tickets/${t1.id}/status`,
    { user: agent, body: { status: 'REOPENED', version: 11 } },
  );
  expectOk('RESOLVED -> REOPENED -> 200', reopened);
  check(
    'REOPENED sets reopenedAt and clears resolvedAt/closedAt, version 12',
    reopened.data?.status === 'REOPENED' &&
      reopened.data?.version === 12 &&
      reopened.data?.reopenedAt !== null &&
      reopened.data?.resolvedAt === null &&
      reopened.data?.closedAt === null,
    reopened.data,
  );
  t1 = reopened.data;

  const closedFromReopened = await api(
    'PATCH',
    `/api/v1/tickets/${t1.id}/status`,
    { user: agent, body: { status: 'CLOSED', version: 12 } },
  );
  expectOk('REOPENED -> CLOSED -> 200', closedFromReopened);
  check(
    'CLOSED sets closedAt and resolvedAt fallback, version 13',
    closedFromReopened.data?.status === 'CLOSED' &&
      closedFromReopened.data?.version === 13 &&
      closedFromReopened.data?.closedAt !== null &&
      closedFromReopened.data?.resolvedAt !== null,
    closedFromReopened.data,
  );
  t1 = closedFromReopened.data;

  const closedToOpen = await api(
    'PATCH',
    `/api/v1/tickets/${t1.id}/status`,
    { user: agent, body: { status: 'OPEN', version: t1.version } },
  );
  expectError('CLOSED -> OPEN invalid transition -> 400', closedToOpen, 400);

  const reopenedFromClosed = await api(
    'PATCH',
    `/api/v1/tickets/${t1.id}/status`,
    { user: agent, body: { status: 'REOPENED', version: 13 } },
  );
  expectOk('CLOSED -> REOPENED -> 200', reopenedFromClosed);
  check(
    'reopening from CLOSED clears resolution and close timestamps, version 14',
    reopenedFromClosed.data?.status === 'REOPENED' &&
      reopenedFromClosed.data?.version === 14 &&
      reopenedFromClosed.data?.reopenedAt !== null &&
      reopenedFromClosed.data?.resolvedAt === null &&
      reopenedFromClosed.data?.closedAt === null,
    reopenedFromClosed.data,
  );
  t1 = reopenedFromClosed.data;

  const backToProgress = await api(
    'PATCH',
    `/api/v1/tickets/${t1.id}/status`,
    { user: agent, body: { status: 'IN_PROGRESS', version: 14 } },
  );
  expectOk('REOPENED -> IN_PROGRESS -> 200', backToProgress);
  check(
    'ticket 1 final IN_PROGRESS at version 15 with reopenedAt retained',
    backToProgress.data?.status === 'IN_PROGRESS' &&
      backToProgress.data?.version === 15 &&
      backToProgress.data?.reopenedAt !== null &&
      backToProgress.data?.resolvedAt === null &&
      backToProgress.data?.closedAt === null,
    backToProgress.data,
  );
  t1 = backToProgress.data;
  ctx.tickets.t1 = t1;

  let t2 = ctx.tickets.t2;
  const t2Resolved = await api(
    'PATCH',
    `/api/v1/tickets/${t2.id}/status`,
    { user: admin, body: { status: 'RESOLVED', version: 0 } },
  );
  expectOk('ADMIN resolves ticket 2 -> 200', t2Resolved);
  check(
    'ticket 2 RESOLVED at version 1',
    t2Resolved.data?.status === 'RESOLVED' &&
      t2Resolved.data?.version === 1 &&
      t2Resolved.data?.resolvedAt !== null,
    t2Resolved.data,
  );
  t2 = t2Resolved.data;

  const t2ResolvedMs = Date.parse(t2.resolvedAt);
  await new Promise((resolve) => setTimeout(resolve, 30));

  const t2Closed = await api(
    'PATCH',
    `/api/v1/tickets/${t2.id}/status`,
    { user: admin, body: { status: 'CLOSED', version: 1 } },
  );
  expectOk('ADMIN closes resolved ticket 2 -> 200', t2Closed);
  check(
    'ticket 2 CLOSED at version 2 keeps original resolvedAt and sets closedAt',
    t2Closed.data?.status === 'CLOSED' &&
      t2Closed.data?.version === 2 &&
      Date.parse(t2Closed.data?.resolvedAt) === t2ResolvedMs &&
      t2Closed.data?.closedAt !== null,
    t2Closed.data,
  );
  t2 = t2Closed.data;

  const t2ClosedToOpen = await api(
    'PATCH',
    `/api/v1/tickets/${t2.id}/status`,
    { user: admin, body: { status: 'OPEN', version: 2 } },
  );
  expectError('ticket 2 CLOSED -> OPEN invalid -> 400', t2ClosedToOpen, 400);

  const t2Reopened = await api(
    'PATCH',
    `/api/v1/tickets/${t2.id}/status`,
    { user: admin, body: { status: 'REOPENED', version: 2 } },
  );
  expectOk('ticket 2 CLOSED -> REOPENED -> 200', t2Reopened);
  check(
    'ticket 2 REOPENED at version 3 clears timestamps',
    t2Reopened.data?.status === 'REOPENED' &&
      t2Reopened.data?.version === 3 &&
      t2Reopened.data?.resolvedAt === null &&
      t2Reopened.data?.closedAt === null,
    t2Reopened.data,
  );
  t2 = t2Reopened.data;

  const t2ResolvedAgain = await api(
    'PATCH',
    `/api/v1/tickets/${t2.id}/status`,
    { user: admin, body: { status: 'RESOLVED', version: 3 } },
  );
  const t2ResolvedAgainMs = Date.parse(t2ResolvedAgain.data?.resolvedAt ?? 0);
  await new Promise((resolve) => setTimeout(resolve, 30));
  const t2ClosedFinal = await api(
    'PATCH',
    `/api/v1/tickets/${t2.id}/status`,
    { user: admin, body: { status: 'CLOSED', version: 4 } },
  );
  expectOk('ticket 2 resolved again and closed final -> 200', t2ClosedFinal);
  check(
    'ticket 2 final CLOSED at version 5 with fresh resolution timestamps',
    t2ClosedFinal.data?.status === 'CLOSED' &&
      t2ClosedFinal.data?.version === 5 &&
      t2ClosedFinal.data?.resolvedAt !== null &&
      t2ClosedFinal.data?.closedAt !== null &&
      Date.parse(t2ClosedFinal.data.resolvedAt) === t2ResolvedAgainMs &&
      Date.parse(t2ClosedFinal.data.closedAt) >= t2ResolvedAgainMs,
    t2ClosedFinal.data,
  );
  t2 = t2ClosedFinal.data;
  ctx.tickets.t2 = t2;

  section('Soft delete and restore');

  const t3Res = await api('POST', '/api/v1/tickets', {
    user: agent,
    body: {
      title: 'Printer broken',
      description: 'Office printer not responding',
      priority: 'LOW',
      departmentId: depts.tech.id,
      categoryId: cats.bug.id,
      customerId: accounts.customer.id,
      tags: ['hardware'],
    },
  });
  expectOk('AGENT creates ticket 3 for first customer -> 201', t3Res, 201);
  const t3 = t3Res.data;
  check(
    'ticket 3 gets ACM-000003, creator agent, customer first customer, priority LOW',
    t3?.ticketNumber === 'ACM-000003' &&
      t3.createdBy === accounts.agent.id &&
      t3.customerId === accounts.customer.id &&
      t3.priority === 'LOW' &&
      t3.status === 'OPEN' &&
      t3.version === 0,
    t3,
  );
  ctx.tickets.t3 = t3;

  const agentDelete = await api('DELETE', `/api/v1/tickets/${t3.id}`, {
    user: agent,
  });
  expectError('AGENT cannot soft delete ticket -> 403', agentDelete, 403);

  const deleteRes = await api('DELETE', `/api/v1/tickets/${t3.id}`, {
    user: admin,
  });
  expectOk('ADMIN soft deletes ticket 3 -> 200', deleteRes);
  check(
    'delete response includes message and ticket id',
    typeof deleteRes.data?.message === 'string' &&
      deleteRes.data.message.toLowerCase().includes('deleted') &&
      deleteRes.data?.id === t3.id,
    deleteRes.data,
  );

  const getDeletedAdmin = await api('GET', `/api/v1/tickets/${t3.id}`, {
    user: admin,
  });
  expectError('soft-deleted ticket get -> 404', getDeletedAdmin, 404);

  const getDeletedCustomer = await api('GET', `/api/v1/tickets/${t3.id}`, {
    user: customer,
  });
  expectError('soft-deleted ticket invisible to customer -> 404', getDeletedCustomer, 404);

  const deleteAgain = await api('DELETE', `/api/v1/tickets/${t3.id}`, {
    user: admin,
  });
  expectError('deleting already soft-deleted ticket -> 404', deleteAgain, 404);

  const agentListAfterDelete = await api('GET', '/api/v1/tickets', {
    user: agent,
  });
  check(
    'default ticket list excludes soft-deleted ticket',
    agentListAfterDelete.data?.total === 2 &&
      agentListAfterDelete.data.items.every((item) => item.id !== t3.id),
    agentListAfterDelete.data,
  );

  const adminListIncludingDeleted = await api(
    'GET',
    '/api/v1/tickets?includeDeleted=true',
    { user: admin },
  );
  const deletedEntry = adminListIncludingDeleted.data?.items?.find(
    (item) => item.id === t3.id,
  );
  check(
    'ADMIN includeDeleted=true list shows ticket 3 with deletedAt and deletedBy',
    adminListIncludingDeleted.data?.total === 3 &&
      deletedEntry?.deletedAt !== null &&
      deletedEntry?.deletedBy === accounts.admin.id,
    { total: adminListIncludingDeleted.data?.total, deletedEntry },
  );

  const customerListAfterDelete = await api('GET', '/api/v1/tickets', {
    user: customer,
  });
  check(
    'CUSTOMER list excludes their soft-deleted ticket',
    customerListAfterDelete.data?.total === 1 &&
      customerListAfterDelete.data.items[0].id === t1.id,
    customerListAfterDelete.data,
  );

  const agentRestore = await api(
    'PATCH',
    `/api/v1/tickets/${t3.id}/restore`,
    { user: agent },
  );
  expectError('AGENT cannot restore ticket -> 403', agentRestore, 403);

  const restoreRes = await api(
    'PATCH',
    `/api/v1/tickets/${t3.id}/restore`,
    { user: admin },
  );
  expectOk('ADMIN restores ticket 3 -> 200', restoreRes);
  check(
    'restored ticket clears deletion fields and advances version to 2',
    restoreRes.data?.deletedAt === null &&
      restoreRes.data?.deletedBy === null &&
      restoreRes.data?.version === 2 &&
      restoreRes.data?.status === 'OPEN' &&
      restoreRes.data?.customerId === accounts.customer.id,
    restoreRes.data,
  );

  const restoreAgain = await api(
    'PATCH',
    `/api/v1/tickets/${t3.id}/restore`,
    { user: admin },
  );
  expectError('restoring active ticket -> 400', restoreAgain, 400, 'not deleted');

  const restoreMissing = await api(
    'PATCH',
    `/api/v1/tickets/${MISSING_ID}/restore`,
    { user: admin },
  );
  expectError('restoring nonexistent ticket -> 404', restoreMissing, 404);

  const restoreBadId = await api(
    'PATCH',
    '/api/v1/tickets/not-an-id/restore',
    { user: admin },
  );
  expectError('restoring malformed ticket id -> 400', restoreBadId, 400);

  const customerListAfterRestore = await api('GET', '/api/v1/tickets', {
    user: customer,
  });
  check(
    'CUSTOMER sees restored ticket again',
    customerListAfterRestore.data?.total === 2 &&
      customerListAfterRestore.data.items.some((item) => item.id === t3.id),
    customerListAfterRestore.data,
  );

  ctx.tickets.t3 = restoreRes.data;

  section('Bulk assignment');

  const t4Res = await api('POST', '/api/v1/tickets', {
    user: agent,
    body: {
      title: 'Bulk ticket four',
      description: 'Bulk assignment target four',
      priority: 'LOW',
      departmentId: depts.tech.id,
      categoryId: cats.bug.id,
      customerId: accounts.customer2.id,
      tags: ['bulk'],
    },
  });
  const t5Res = await api('POST', '/api/v1/tickets', {
    user: agent,
    body: {
      title: 'Bulk ticket five',
      description: 'Bulk assignment target five',
      priority: 'HIGH',
      departmentId: depts.tech.id,
      categoryId: cats.bug.id,
      customerId: accounts.customer2.id,
      tags: ['bulk'],
    },
  });
  expectOk('create ticket 4 -> 201', t4Res, 201);
  expectOk('create ticket 5 -> 201', t5Res, 201);
  let t4 = t4Res.data;
  let t5 = t5Res.data;
  check(
    'tickets 4 and 5 get sequential numbers ACM-000004 and ACM-000005',
    t4.ticketNumber === 'ACM-000004' &&
      t5.ticketNumber === 'ACM-000005' &&
      t4.customerId === accounts.customer2.id &&
      t5.customerId === accounts.customer2.id,
    { four: t4.ticketNumber, five: t5.ticketNumber },
  );

  const customerBulk = await api('PATCH', '/api/v1/tickets/bulk/assign', {
    user: customer,
    body: { ticketIds: [t4.id, t5.id], assignedAgentId: accounts.agent.id },
  });
  expectError('CUSTOMER cannot bulk assign -> 403', customerBulk, 403);

  const bulkAssign = await api('PATCH', '/api/v1/tickets/bulk/assign', {
    user: agent,
    body: { ticketIds: [t4.id, t5.id], assignedAgentId: accounts.agent.id },
  });
  expectOk('AGENT bulk assigns both tickets to self -> 200', bulkAssign);
  check(
    'bulk assign reports matched=2, modified=2, assignedAgentId',
    bulkAssign.data?.matched === 2 &&
      bulkAssign.data?.modified === 2 &&
      bulkAssign.data?.assignedAgentId === accounts.agent.id,
    bulkAssign.data,
  );
  t4 = (await api('GET', `/api/v1/tickets/${t4.id}`, { user: agent })).data;
  t5 = (await api('GET', `/api/v1/tickets/${t5.id}`, { user: agent })).data;
  check(
    'bulk assignment persisted assignee and incremented each version to 1',
    t4.assignedAgentId === accounts.agent.id &&
      t5.assignedAgentId === accounts.agent.id &&
      t4.version === 1 &&
      t5.version === 1,
    { t4: { assigned: t4.assignedAgentId, v: t4.version }, t5: { assigned: t5.assignedAgentId, v: t5.version } },
  );

  const bulkUnassign = await api('PATCH', '/api/v1/tickets/bulk/assign', {
    user: agent,
    body: { ticketIds: [t4.id, t5.id], assignedAgentId: null },
  });
  expectOk('AGENT bulk unassigns both tickets -> 200', bulkUnassign);
  check(
    'bulk unassign reports matched=2, modified=2, assignedAgentId null',
    bulkUnassign.data?.matched === 2 &&
      bulkUnassign.data?.modified === 2 &&
      bulkUnassign.data?.assignedAgentId === null,
    bulkUnassign.data,
  );
  t4 = (await api('GET', `/api/v1/tickets/${t4.id}`, { user: agent })).data;
  t5 = (await api('GET', `/api/v1/tickets/${t5.id}`, { user: agent })).data;
  check(
    'bulk unassignment persisted and incremented versions to 2',
    t4.assignedAgentId === null &&
      t5.assignedAgentId === null &&
      t4.version === 2 &&
      t5.version === 2,
    { t4Version: t4.version, t5Version: t5.version },
  );

  const bulkInvalidAgent = await api('PATCH', '/api/v1/tickets/bulk/assign', {
    user: agent,
    body: { ticketIds: [t4.id, t5.id], assignedAgentId: accounts.customer.id },
  });
  expectError(
    'bulk assign to CUSTOMER user rejected before updates -> 400',
    bulkInvalidAgent,
    400,
  );

  const bulkMissingTicket = await api('PATCH', '/api/v1/tickets/bulk/assign', {
    user: agent,
    body: { ticketIds: [t4.id, MISSING_ID], assignedAgentId: accounts.agent.id },
  });
  expectError(
    'bulk assign with missing ticket rejected atomically -> 404',
    bulkMissingTicket,
    404,
  );

  const t5AfterFailedBulk = await api('GET', `/api/v1/tickets/${t5.id}`, {
    user: agent,
  });
  check(
    'failed bulk assign leaves target ticket untouched',
    t5AfterFailedBulk.data?.assignedAgentId === null &&
      t5AfterFailedBulk.data?.version === 2,
    t5AfterFailedBulk.data,
  );

  const bulkMalformed = await api('PATCH', '/api/v1/tickets/bulk/assign', {
    user: agent,
    body: { ticketIds: ['not-an-id'], assignedAgentId: accounts.agent.id },
  });
  expectError('bulk assign with malformed ticket id -> 400', bulkMalformed, 400);

  const bulkMissingField = await api('PATCH', '/api/v1/tickets/bulk/assign', {
    user: agent,
    body: { ticketIds: [t4.id] },
  });
  expectError('bulk assign without assignedAgentId -> 400', bulkMissingField, 400);

  const bulkEmpty = await api('PATCH', '/api/v1/tickets/bulk/assign', {
    user: agent,
    body: { ticketIds: [], assignedAgentId: accounts.agent.id },
  });
  expectError('bulk assign with empty ticketIds -> 400', bulkEmpty, 400);

  const tooManyIds = Array.from(
    { length: 101 },
    (_value, index) => index.toString(16).padStart(24, '0'),
  );
  const bulkTooMany = await api('PATCH', '/api/v1/tickets/bulk/assign', {
    user: agent,
    body: { ticketIds: tooManyIds, assignedAgentId: accounts.agent.id },
  });
  expectError('bulk assign with more than 100 ticketIds -> 400', bulkTooMany, 400);

  const deleteT4 = await api('DELETE', `/api/v1/tickets/${t4.id}`, {
    user: admin,
  });
  expectOk('ADMIN soft deletes ticket 4 before bulk assign test', deleteT4);

  const bulkWithDeleted = await api('PATCH', '/api/v1/tickets/bulk/assign', {
    user: agent,
    body: { ticketIds: [t4.id, t5.id], assignedAgentId: accounts.agent.id },
  });
  expectError(
    'bulk assign including soft-deleted ticket -> 404',
    bulkWithDeleted,
    404,
  );

  const t5AfterDeletedBulk = await api('GET', `/api/v1/tickets/${t5.id}`, {
    user: agent,
  });
  check(
    'failed bulk assign with deleted ticket leaves ticket 5 unchanged',
    t5AfterDeletedBulk.data?.assignedAgentId === null &&
      t5AfterDeletedBulk.data?.version === 2,
    t5AfterDeletedBulk.data,
  );

  const restoreT4 = await api(
    'PATCH',
    `/api/v1/tickets/${t4.id}/restore`,
    { user: admin },
  );
  expectOk('ADMIN restores ticket 4 after bulk test -> 200', restoreT4);
  check(
    'restored ticket 4 at version 4, unassigned and OPEN',
    restoreT4.data?.version === 4 &&
      restoreT4.data?.assignedAgentId === null &&
      restoreT4.data?.status === 'OPEN',
    restoreT4.data,
  );

  ctx.tickets.t4 = restoreT4.data;
  ctx.tickets.t5 = t5AfterDeletedBulk.data;

  const auditTicket = await api(
    'GET',
    '/api/v1/audit-logs?resourceType=ticket&limit=100',
    { user: owner },
  );
  check(
    'ticket audit trail includes created, updated, assigned, status, deleted, restored',
    auditTicket.status === 200 &&
      [
        'ticket.created',
        'ticket.updated',
        'ticket.assigned',
        'ticket.status_changed',
        'ticket.deleted',
        'ticket.restored',
      ].every((action) =>
        auditTicket.data?.items?.some((item) => item.action === action),
      ),
    auditTicket.data?.items?.map((item) => item.action),
  );
}
