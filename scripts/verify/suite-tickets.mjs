import {
  api,
  check,
  expectError,
  expectOk,
  section,
} from './lib.mjs';

const HEX24 = /^[0-9a-f]{24}$/i;
const MISSING_ID = '000000000000000000000000';

export async function suiteTickets(ctx) {
  const { accounts, sessions, orgs, depts, cats } = ctx;
  const owner = sessions.owner;
  const admin = sessions.admin;
  const agent = sessions.agent;
  const customer = sessions.customer;
  const customer2 = sessions.customer2;
  const orgA = orgs.a;
  ctx.tickets = {};

  section('Ticket creation, numbering, defaults, and validation');

  const t1Res = await api('POST', '/api/v1/tickets', {
    user: customer,
    body: {
      title: 'Login fails',
      description: 'Cannot log in after password reset',
      departmentId: depts.tech.id,
      categoryId: cats.bug.id,
      tags: ['Auth', 'URGENT'],
    },
  });
  expectOk('CUSTOMER creates own ticket -> 201', t1Res, 201);
  const t1 = t1Res.data;
  ctx.tickets.t1 = t1;
  check(
    'ticket 1 gets sequential number ACM-000001, OPEN status, org default priority',
    HEX24.test(t1?.id) &&
      t1.organizationId === orgA.id &&
      t1.ticketNumber === 'ACM-000001' &&
      t1.status === 'OPEN' &&
      t1.priority === 'HIGH' &&
      t1.version === 0 &&
      t1.assignedAgentId === null &&
      t1.resolvedAt === null &&
      t1.closedAt === null &&
      t1.reopenedAt === null &&
      t1.deletedAt === null &&
      t1.deletedBy === null,
    t1,
  );
  check(
    'CUSTOMER-created ticket uses caller as customer and creator, tags normalized',
    t1.customerId === accounts.customer.id &&
      t1.createdBy === accounts.customer.id &&
      Array.isArray(t1.tags) &&
      t1.tags.length === 2 &&
      t1.tags.includes('auth') &&
      t1.tags.includes('urgent'),
    t1,
  );

  const t2Res = await api('POST', '/api/v1/tickets', {
    user: agent,
    body: {
      title: 'Invoice mismatch',
      description: 'Charged twice for invoice',
      priority: 'URGENT',
      departmentId: depts.billing.id,
      categoryId: cats.billing.id,
      customerId: accounts.customer2.id,
      assignedAgentId: accounts.admin.id,
      tags: ['Billing', 'billing'],
    },
  });
  expectOk('AGENT creates ticket for another customer with assignment -> 201', t2Res, 201);
  const t2 = t2Res.data;
  ctx.tickets.t2 = t2;
  check(
    'ticket 2 increments sequence, sets creator/customer/assignee, dedupes tags',
    t2?.ticketNumber === 'ACM-000002' &&
      t2.customerId === accounts.customer2.id &&
      t2.createdBy === accounts.agent.id &&
      t2.assignedAgentId === accounts.admin.id &&
      t2.priority === 'URGENT' &&
      t2.departmentId === depts.billing.id &&
      t2.categoryId === cats.billing.id &&
      t2.tags?.length === 1 &&
      t2.tags[0] === 'billing' &&
      t2.version === 0,
    t2,
  );

  const customerForOther = await api('POST', '/api/v1/tickets', {
    user: customer,
    body: {
      title: 'Ticket for someone else',
      description: 'Should not be allowed',
      departmentId: depts.tech.id,
      categoryId: cats.bug.id,
      customerId: accounts.customer2.id,
    },
  });
  expectError(
    'CUSTOMER cannot create ticket for another customer -> 403',
    customerForOther,
    403,
  );

  const customerAssign = await api('POST', '/api/v1/tickets', {
    user: customer,
    body: {
      title: 'Self assigned ticket',
      description: 'Should not be allowed',
      departmentId: depts.tech.id,
      categoryId: cats.bug.id,
      assignedAgentId: accounts.agent.id,
    },
  });
  expectError('CUSTOMER cannot set assignedAgentId -> 403', customerAssign, 403);

  const missingCustomer = await api('POST', '/api/v1/tickets', {
    user: agent,
    body: {
      title: 'Ghost customer ticket',
      description: 'Customer does not exist',
      departmentId: depts.tech.id,
      categoryId: cats.bug.id,
      customerId: MISSING_ID,
    },
  });
  expectError(
    'agent creating ticket for non-member customer -> 400',
    missingCustomer,
    400,
  );

  const missingDept = await api('POST', '/api/v1/tickets', {
    user: agent,
    body: {
      title: 'Missing department ticket',
      description: 'Department does not exist',
      departmentId: MISSING_ID,
      categoryId: cats.bug.id,
      customerId: accounts.customer.id,
    },
  });
  expectError(
    'ticket with nonexistent department -> 400',
    missingDept,
    400,
    'Department',
  );

  const missingCat = await api('POST', '/api/v1/tickets', {
    user: agent,
    body: {
      title: 'Missing category ticket',
      description: 'Category does not exist',
      departmentId: depts.tech.id,
      categoryId: MISSING_ID,
      customerId: accounts.customer.id,
    },
  });
  expectError(
    'ticket with nonexistent category -> 400',
    missingCat,
    400,
    'Category',
  );

  const badTitle = await api('POST', '/api/v1/tickets', {
    user: customer,
    body: {
      title: 'A',
      description: 'Title too short',
      departmentId: depts.tech.id,
      categoryId: cats.bug.id,
    },
  });
  expectError('ticket title too short -> 400', badTitle, 400);

  const extraTicketField = await api('POST', '/api/v1/tickets', {
    user: customer,
    body: {
      title: 'Unknown field ticket',
      description: 'Should be rejected',
      departmentId: depts.tech.id,
      categoryId: cats.bug.id,
      status: 'CLOSED',
    },
  });
  expectError('unknown field on ticket create rejected -> 400', extraTicketField, 400);

  section('Ticket reads, tenant isolation, and customer scoping');

  const getT1Customer = await api('GET', `/api/v1/tickets/${t1.id}`, {
    user: customer,
  });
  expectOk('CUSTOMER gets own ticket -> 200', getT1Customer);
  check(
    'ticket get returns full ticket DTO',
    getT1Customer.data?.id === t1.id &&
      getT1Customer.data?.ticketNumber === 'ACM-000001' &&
      getT1Customer.data?.description ===
        'Cannot log in after password reset',
    getT1Customer.data,
  );

  const getT2Customer = await api('GET', `/api/v1/tickets/${t2.id}`, {
    user: customer,
  });
  expectError(
    'CUSTOMER gets 404 for another customer ticket -> 404',
    getT2Customer,
    404,
  );

  const getT2Customer2 = await api('GET', `/api/v1/tickets/${t2.id}`, {
    user: customer2,
  });
  expectOk('second CUSTOMER gets ticket where they are customer -> 200', getT2Customer2);

  const getT1Customer2 = await api('GET', `/api/v1/tickets/${t1.id}`, {
    user: customer2,
  });
  expectError(
    'second CUSTOMER gets 404 for first customer ticket -> 404',
    getT1Customer2,
    404,
  );

  const getT1Agent = await api('GET', `/api/v1/tickets/${t1.id}`, {
    user: agent,
  });
  expectOk('AGENT gets any tenant ticket -> 200', getT1Agent);

  const getT1Outsider = await api('GET', `/api/v1/tickets/${t1.id}`, {
    user: sessions.outsider,
  });
  expectError(
    'outsider from another tenant gets 404 -> 404',
    getT1Outsider,
    404,
  );

  const invalidTicketId = await api('GET', '/api/v1/tickets/not-an-id', {
    user: agent,
  });
  expectError('ticket get with malformed id -> 400', invalidTicketId, 400);

  const missingTicket = await api('GET', `/api/v1/tickets/${MISSING_ID}`, {
    user: agent,
  });
  expectError('ticket get for nonexistent ticket -> 404', missingTicket, 404);

  const customerPatchTicket = await api('PATCH', `/api/v1/tickets/${t1.id}`, {
    user: customer,
    body: { title: 'Customer edit attempt', version: 0 },
  });
  expectError(
    'CUSTOMER cannot update ticket (no ticket:update permission) -> 403',
    customerPatchTicket,
    403,
  );

  const customerAssignTicket = await api(
    'PATCH',
    `/api/v1/tickets/${t1.id}/assign`,
    { user: customer, body: { assignedAgentId: accounts.agent.id, version: 0 } },
  );
  expectError('CUSTOMER cannot assign ticket -> 403', customerAssignTicket, 403);

  const customerStatusTicket = await api(
    'PATCH',
    `/api/v1/tickets/${t1.id}/status`,
    { user: customer, body: { status: 'CLOSED', version: 0 } },
  );
  expectError(
    'CUSTOMER cannot change ticket status -> 403',
    customerStatusTicket,
    403,
  );

  const customerDeleteTicket = await api(
    'DELETE',
    `/api/v1/tickets/${t1.id}`,
    { user: customer },
  );
  expectError('CUSTOMER cannot delete ticket -> 403', customerDeleteTicket, 403);

  const customerRestoreTicket = await api(
    'PATCH',
    `/api/v1/tickets/${t1.id}/restore`,
    { user: customer },
  );
  expectError(
    'CUSTOMER cannot restore ticket -> 403',
    customerRestoreTicket,
    403,
  );

  const outsiderPatch = await api('PATCH', `/api/v1/tickets/${t1.id}`, {
    user: sessions.outsider,
    body: { title: 'Tenant escape', version: 0 },
  });
  expectError(
    'outsider PATCH on another tenant ticket -> 404',
    outsiderPatch,
    404,
  );

  section('Ticket update, optimistic concurrency, assignment, and department consistency');

  const updateT1 = await api('PATCH', `/api/v1/tickets/${t1.id}`, {
    user: agent,
    body: {
      title: 'Login fails after reset',
      description: 'Updated description with keyword zebra',
      tags: ['Auth', 'Reset'],
      version: 0,
    },
  });
  expectOk('AGENT updates ticket fields with current version -> 200', updateT1);
  check(
    'ticket update increments version to 1 and normalizes tags',
    updateT1.data?.version === 1 &&
      updateT1.data?.title === 'Login fails after reset' &&
      updateT1.data?.description === 'Updated description with keyword zebra' &&
      updateT1.data?.tags?.length === 2 &&
      updateT1.data?.tags.includes('auth') &&
      updateT1.data?.tags.includes('reset'),
    updateT1.data,
  );
  ctx.tickets.t1 = updateT1.data;

  const staleUpdate = await api('PATCH', `/api/v1/tickets/${t1.id}`, {
    user: agent,
    body: { priority: 'LOW', version: 0 },
  });
  expectError(
    'stale version update -> 409 version conflict',
    staleUpdate,
    409,
    'modified by another request',
  );

  const missingVersion = await api('PATCH', `/api/v1/tickets/${t1.id}`, {
    user: agent,
    body: { priority: 'LOW' },
  });
  expectError('ticket update without version -> 400', missingVersion, 400);

  const negativeVersion = await api('PATCH', `/api/v1/tickets/${t1.id}`, {
    user: agent,
    body: { priority: 'LOW', version: -1 },
  });
  expectError('ticket update with negative version -> 400', negativeVersion, 400);

  const assignWrongDept = await api(
    'PATCH',
    `/api/v1/tickets/${t1.id}/assign`,
    {
      user: agent,
      body: { assignedAgentId: accounts.admin.id, version: 1 },
    },
  );
  expectError(
    'assigning admin who is not in ticket department -> 400',
    assignWrongDept,
    400,
    'does not belong',
  );

  const assignCustomerRole = await api(
    'PATCH',
    `/api/v1/tickets/${t1.id}/assign`,
    {
      user: agent,
      body: { assignedAgentId: accounts.customer.id, version: 1 },
    },
  );
  expectError(
    'assigning a CUSTOMER user as agent -> 400',
    assignCustomerRole,
    400,
  );

  const assignBadId = await api('PATCH', `/api/v1/tickets/${t1.id}/assign`, {
    user: agent,
    body: { assignedAgentId: 'not-an-id', version: 1 },
  });
  expectError('assign with malformed agent id -> 400', assignBadId, 400);

  const assignAgent = await api('PATCH', `/api/v1/tickets/${t1.id}/assign`, {
    user: agent,
    body: { assignedAgentId: accounts.agent.id, version: 1 },
  });
  expectOk('AGENT assigns ticket to agent in department -> 200', assignAgent);
  check(
    'assignment sets agent and increments version to 2',
    assignAgent.data?.assignedAgentId === accounts.agent.id &&
      assignAgent.data?.version === 2,
    assignAgent.data,
  );
  ctx.tickets.t1 = assignAgent.data;

  const assignSameAgent = await api(
    'PATCH',
    `/api/v1/tickets/${t1.id}/assign`,
    {
      user: agent,
      body: { assignedAgentId: accounts.agent.id, version: 2 },
    },
  );
  expectOk('assigning same agent with current version is a no-op 200', assignSameAgent);
  check(
    'no-op assignment does not increment version',
    assignSameAgent.data?.version === 2 &&
      assignSameAgent.data?.assignedAgentId === accounts.agent.id,
    assignSameAgent.data,
  );

  const staleAssign = await api('PATCH', `/api/v1/tickets/${t1.id}/assign`, {
    user: agent,
    body: { assignedAgentId: null, version: 1 },
  });
  expectError('stale version assignment -> 409', staleAssign, 409);

  const unassign = await api('PATCH', `/api/v1/tickets/${t1.id}/assign`, {
    user: agent,
    body: { assignedAgentId: null, version: 2 },
  });
  expectOk('unassign with null agent -> 200', unassign);
  check(
    'unassign clears assignedAgentId and increments version to 3',
    unassign.data?.assignedAgentId === null && unassign.data?.version === 3,
    unassign.data,
  );
  ctx.tickets.t1 = unassign.data;

  const moveTicket = await api('PATCH', `/api/v1/tickets/${t1.id}`, {
    user: agent,
    body: {
      title: 'Billing login issue',
      departmentId: depts.billing.id,
      categoryId: cats.billing.id,
      version: 3,
    },
  });
  expectOk('AGENT moves unassigned ticket to Billing -> 200', moveTicket);
  check(
    'department/category moved and version incremented to 4',
    moveTicket.data?.departmentId === depts.billing.id &&
      moveTicket.data?.categoryId === cats.billing.id &&
      moveTicket.data?.version === 4,
    moveTicket.data,
  );
  ctx.tickets.t1 = moveTicket.data;

  const assignAdmin = await api('PATCH', `/api/v1/tickets/${t1.id}/assign`, {
    user: agent,
    body: { assignedAgentId: accounts.admin.id, version: 4 },
  });
  expectOk('assign admin who belongs to Billing -> 200', assignAdmin);
  check(
    'admin assigned and version incremented to 5',
    assignAdmin.data?.assignedAgentId === accounts.admin.id &&
      assignAdmin.data?.version === 5,
    assignAdmin.data,
  );
  ctx.tickets.t1 = assignAdmin.data;

  const moveWithWrongAgent = await api('PATCH', `/api/v1/tickets/${t1.id}`, {
    user: agent,
    body: { departmentId: depts.tech.id, version: 5 },
  });
  expectError(
    'moving ticket to department where assignee is not an agent -> 400',
    moveWithWrongAgent,
    400,
    'does not belong',
  );

  const unassignForMove = await api(
    'PATCH',
    `/api/v1/tickets/${t1.id}/assign`,
    { user: agent, body: { assignedAgentId: null, version: 5 } },
  );
  expectOk('unassign before moving back -> 200', unassignForMove);
  ctx.tickets.t1 = unassignForMove.data;

  const moveBack = await api('PATCH', `/api/v1/tickets/${t1.id}`, {
    user: agent,
    body: {
      title: 'Login fails after reset',
      departmentId: depts.tech.id,
      categoryId: cats.bug.id,
      version: 6,
    },
  });
  expectOk('move ticket back to Technical Support -> 200', moveBack);
  check(
    'ticket back in tech/bug at version 7',
    moveBack.data?.departmentId === depts.tech.id &&
      moveBack.data?.categoryId === cats.bug.id &&
      moveBack.data?.version === 7 &&
      moveBack.data?.title === 'Login fails after reset',
    moveBack.data,
  );
  ctx.tickets.t1 = moveBack.data;

  const assignAgentFinal = await api(
    'PATCH',
    `/api/v1/tickets/${t1.id}/assign`,
    { user: agent, body: { assignedAgentId: accounts.agent.id, version: 7 } },
  );
  expectOk('assign agent after moving back -> 200', assignAgentFinal);
  check(
    'ticket assigned to agent at version 8',
    assignAgentFinal.data?.assignedAgentId === accounts.agent.id &&
      assignAgentFinal.data?.version === 8 &&
      assignAgentFinal.data?.departmentId === depts.tech.id,
    assignAgentFinal.data,
  );
  ctx.tickets.t1 = assignAgentFinal.data;

  const [raceA, raceB] = await Promise.all([
    api('PATCH', `/api/v1/tickets/${t1.id}`, {
      user: agent,
      body: { priority: 'LOW', version: 8 },
    }),
    api('PATCH', `/api/v1/tickets/${t1.id}`, {
      user: agent,
      body: { priority: 'URGENT', version: 8 },
    }),
  ]);
  check(
    'concurrent updates with same version: exactly one 200 and one 409',
    [raceA.status, raceB.status].sort((a, b) => a - b).join(',') === '200,409',
    { a: { status: raceA.status, body: raceA.json }, b: { status: raceB.status, body: raceB.json } },
  );
  const winner = raceA.status === 200 ? raceA : raceB;
  const refreshedT1 = await api('GET', `/api/v1/tickets/${t1.id}`, {
    user: agent,
  });
  check(
    'winner persisted version 9 and winning priority',
    refreshedT1.data?.version === 9 &&
      refreshedT1.data?.priority === winner.data?.priority &&
      ['LOW', 'URGENT'].includes(refreshedT1.data?.priority),
    refreshedT1.data,
  );
  ctx.tickets.t1 = refreshedT1.data;

  section('Ticket listing, filtering, sorting, pagination, and full-text search');

  const agentList = await api('GET', '/api/v1/tickets', { user: agent });
  expectOk('AGENT lists tickets -> paginated 200', agentList);
  check(
    'paginated shape and total of two tickets',
    Array.isArray(agentList.data?.items) &&
      agentList.data.items.length === 2 &&
      agentList.data.total === 2 &&
      agentList.data.page === 1 &&
      agentList.data.limit === 20 &&
      agentList.data.totalPages === 1 &&
      agentList.data.hasNextPage === false &&
      agentList.data.hasPreviousPage === false,
    agentList.data,
  );

  const customerList = await api('GET', '/api/v1/tickets', {
    user: customer,
  });
  check(
    'CUSTOMER list only includes their own ticket',
    customerList.data?.total === 1 &&
      customerList.data.items.length === 1 &&
      customerList.data.items[0].id === t1.id,
    customerList.data,
  );

  const customer2List = await api('GET', '/api/v1/tickets', {
    user: customer2,
  });
  check(
    'second CUSTOMER list only includes ticket 2',
    customer2List.data?.total === 1 &&
      customer2List.data.items[0].id === t2.id,
    customer2List.data,
  );

  const customerOtherFilter = await api(
    'GET',
    `/api/v1/tickets?customerId=${accounts.customer2.id}`,
    { user: customer },
  );
  expectError(
    'CUSTOMER filtering by another customerId -> 403',
    customerOtherFilter,
    403,
  );

  const agentCustomerFilter = await api(
    'GET',
    `/api/v1/tickets?customerId=${accounts.customer2.id}`,
    { user: agent },
  );
  check(
    'AGENT filtering by customerId returns matching ticket',
    agentCustomerFilter.data?.total === 1 &&
      agentCustomerFilter.data.items[0].id === t2.id,
    agentCustomerFilter.data,
  );

  const filterCases = [
    ['status=OPEN', 2],
    ['priority=URGENT', 1],
    [`departmentId=${depts.tech.id}`, 1],
    [`categoryId=${cats.billing.id}`, 1],
    [`assignedAgentId=${accounts.admin.id}`, 1],
    ['ticketNumber=ACM-000002', 1],
    ['tag=BILLING', 1],
  ];
  for (const [query, expectedTotal] of filterCases) {
    const res = await api('GET', `/api/v1/tickets?${query}`, { user: agent });
    check(
      `ticket filter ${query} returns ${expectedTotal}`,
      res.status === 200 && res.data?.total === expectedTotal,
      { status: res.status, body: res.json },
    );
  }

  const ascList = await api(
    'GET',
    '/api/v1/tickets?sortBy=ticketNumber&sortOrder=asc',
    { user: agent },
  );
  const descList = await api(
    'GET',
    '/api/v1/tickets?sortBy=ticketNumber&sortOrder=desc',
    { user: agent },
  );
  check(
    'ticket sorting by ticketNumber asc/desc works',
    ascList.data?.items?.map((item) => item.ticketNumber).join(',') ===
      'ACM-000001,ACM-000002' &&
      descList.data?.items?.map((item) => item.ticketNumber).join(',') ===
        'ACM-000002,ACM-000001',
    { asc: ascList.data?.items?.map((item) => item.ticketNumber), desc: descList.data?.items?.map((item) => item.ticketNumber) },
  );

  const badSort = await api('GET', '/api/v1/tickets?sortBy=password', {
    user: agent,
  });
  expectError('invalid sortBy field -> 400', badSort, 400);

  const page1 = await api('GET', '/api/v1/tickets?page=1&limit=1', {
    user: agent,
  });
  const page2 = await api('GET', '/api/v1/tickets?page=2&limit=1', {
    user: agent,
  });
  check(
    'ticket pagination page 1 and page 2 flags are correct',
    page1.data?.items?.length === 1 &&
      page1.data?.total === 2 &&
      page1.data?.totalPages === 2 &&
      page1.data?.hasNextPage === true &&
      page1.data?.hasPreviousPage === false &&
      page2.data?.items?.length === 1 &&
      page2.data?.hasNextPage === false &&
      page2.data?.hasPreviousPage === true,
    { page1: page1.data, page2: page2.data },
  );

  const badPage = await api('GET', '/api/v1/tickets?page=0', { user: agent });
  expectError('page=0 rejected -> 400', badPage, 400);

  const badLimit = await api('GET', '/api/v1/tickets?limit=101', {
    user: agent,
  });
  expectError('limit=101 rejected -> 400', badLimit, 400);

  const nonNumericPage = await api('GET', '/api/v1/tickets?page=abc', {
    user: agent,
  });
  expectError('non-numeric page rejected -> 400', nonNumericPage, 400);

  const searchInvoice = await api(
    'GET',
    `/api/v1/tickets?search=${encodeURIComponent('invoice')}`,
    { user: agent },
  );
  check(
    'full-text search "invoice" matches ticket 2',
    searchInvoice.status === 200 &&
      searchInvoice.data?.total === 1 &&
      searchInvoice.data.items[0].id === t2.id,
    searchInvoice.json,
  );

  const searchZebra = await api(
    'GET',
    `/api/v1/tickets?search=${encodeURIComponent('zebra')}`,
    { user: agent },
  );
  check(
    'full-text search "zebra" matches updated ticket 1 description',
    searchZebra.status === 200 &&
      searchZebra.data?.total === 1 &&
      searchZebra.data.items[0].id === t1.id,
    searchZebra.json,
  );

  const searchTag = await api(
    'GET',
    `/api/v1/tickets?search=${encodeURIComponent('auth')}`,
    { user: agent },
  );
  check(
    'full-text search matches normalized ticket tag',
    searchTag.status === 200 &&
      searchTag.data?.total === 1 &&
      searchTag.data.items[0].id === t1.id,
    searchTag.json,
  );

  const searchNone = await api(
    'GET',
    `/api/v1/tickets?search=${encodeURIComponent('nonexistenttermxyz')}`,
    { user: agent },
  );
  check(
    'full-text search with no match returns empty page',
    searchNone.status === 200 && searchNone.data?.total === 0,
    searchNone.json,
  );

  const searchScopedCustomer = await api(
    'GET',
    `/api/v1/tickets?search=${encodeURIComponent('invoice')}`,
    { user: customer },
  );
  check(
    'full-text search remains scoped to CUSTOMER own tickets',
    searchScopedCustomer.data?.total === 0,
    searchScopedCustomer.data,
  );

  const deletedFlagAgent = await api(
    'GET',
    '/api/v1/tickets?includeDeleted=true',
    { user: agent },
  );
  expectError(
    'AGENT cannot request includeDeleted -> 403',
    deletedFlagAgent,
    403,
  );

  const deletedFlagAdmin = await api(
    'GET',
    '/api/v1/tickets?includeDeleted=true',
    { user: admin },
  );
  expectOk('ADMIN can request includeDeleted -> 200', deletedFlagAdmin);
  check(
    'includeDeleted=true currently still returns two active tickets',
    deletedFlagAdmin.data?.total === 2,
    deletedFlagAdmin.data,
  );

  const invalidTicketQuery = await api(
    'GET',
    '/api/v1/tickets?status=NOPE',
    { user: agent },
  );
  expectError('invalid status filter -> 400', invalidTicketQuery, 400);

  const invalidTicketBool = await api(
    'GET',
    '/api/v1/tickets?includeDeleted=maybe',
    { user: agent },
  );
  expectError('non-boolean includeDeleted rejected -> 400', invalidTicketBool, 400);

  const auditProbe = await api('GET', '/api/v1/audit-logs?resourceType=ticket', {
    user: owner,
  });
  check(
    'ticket audit entries were recorded for creates/updates/assignments',
    auditProbe.status === 200 && auditProbe.data?.total >= 10,
    auditProbe.data?.total,
  );
}
