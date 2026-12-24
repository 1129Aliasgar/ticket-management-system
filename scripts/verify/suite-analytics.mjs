import {
  api,
  check,
  expectError,
  expectOk,
  section,
} from './lib.mjs';

function sum(items, field = 'count') {
  return (items ?? []).reduce((total, item) => total + (item[field] ?? 0), 0);
}

function statusCount(overview, status) {
  return (
    overview?.statusDistribution?.find((item) => item.status === status)
      ?.count ?? -1
  );
}

function priorityCount(overview, priority) {
  return (
    overview?.priorityDistribution?.find((item) => item.priority === priority)
      ?.count ?? -1
  );
}

export async function suiteAnalytics(ctx) {
  const { accounts, sessions, orgs, depts } = ctx;
  const owner = sessions.owner;
  const admin = sessions.admin;
  const agent = sessions.agent;
  const customer = sessions.customer;

  section('Analytics authorization and query validation');

  for (const path of [
    '/api/v1/analytics/overview',
    '/api/v1/analytics/agents',
    '/api/v1/analytics/departments',
  ]) {
    const denied = await api('GET', path, { user: customer });
    expectError(`CUSTOMER denied ${path} -> 403`, denied, 403);
  }

  const agentOverviewDeniedProbe = await api(
    'GET',
    '/api/v1/analytics/overview',
    { user: agent },
  );
  expectOk('AGENT can read analytics overview -> 200', agentOverviewDeniedProbe);

  const zeroDays = await api('GET', '/api/v1/analytics/overview?days=0', {
    user: owner,
  });
  expectError('analytics days=0 rejected -> 400', zeroDays, 400);

  const tooManyDays = await api(
    'GET',
    '/api/v1/analytics/overview?days=91',
    { user: owner },
  );
  expectError('analytics days=91 rejected -> 400', tooManyDays, 400);

  const nonNumericDays = await api(
    'GET',
    '/api/v1/analytics/overview?days=abc',
    { user: owner },
  );
  expectError('analytics days=abc rejected -> 400', nonNumericDays, 400);

  const unknownQuery = await api(
    'GET',
    '/api/v1/analytics/overview?days=7&unexpected=1',
    { user: owner },
  );
  expectError('analytics unknown query param rejected -> 400', unknownQuery, 400);

  const days30 = await api('GET', '/api/v1/analytics/overview?days=30', {
    user: owner,
  });
  expectOk('analytics overview?days=30 -> 200', days30);
  check(
    'days=30 returns 30 consecutive UTC daily trend buckets',
    days30.data?.dailyTrends?.length === 30 &&
      days30.data.dailyTrends.every((item, index, list) => {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(item.date)) return false;
        if (index === 0) return true;
        return (
          Date.parse(`${item.date}T00:00:00.000Z`) -
            Date.parse(`${list[index - 1].date}T00:00:00.000Z`) ===
          86_400_000
        );
      }) &&
      days30.data.dailyTrends[29].date ===
        new Date().toISOString().slice(0, 10),
    days30.data?.dailyTrends,
  );

  section('Analytics overview, agents, and departments baseline');

  const overviewFirst = await api('GET', '/api/v1/analytics/overview', {
    user: owner,
  });
  expectOk('OWNER reads analytics overview -> 200', overviewFirst);
  const overview = overviewFirst.data;
  check(
    'overview totals: 5 active, 0 deleted, 3 open, 1 in progress, 1 closed',
    overview?.totalTickets === 5 &&
      overview?.deletedTickets === 0 &&
      overview?.openTickets === 3 &&
      overview?.inProgressTickets === 1 &&
      overview?.resolvedTickets === 0 &&
      overview?.closedTickets === 1 &&
      overview?.reopenedTickets === 0,
    overview,
  );
  check(
    'overview distributions sum to active totals with correct counts',
    sum(overview?.statusDistribution) === 5 &&
      sum(overview?.priorityDistribution) === 5 &&
      statusCount(overview, 'OPEN') === 3 &&
      statusCount(overview, 'IN_PROGRESS') === 1 &&
      statusCount(overview, 'CLOSED') === 1 &&
      statusCount(overview, 'RESOLVED') === 0 &&
      statusCount(overview, 'REOPENED') === 0 &&
      priorityCount(overview, 'HIGH') === 1 &&
      priorityCount(overview, 'URGENT') >= 1 &&
      priorityCount(overview, 'LOW') >= 2,
    {
      statusDistribution: overview?.statusDistribution,
      priorityDistribution: overview?.priorityDistribution,
    },
  );
  check(
    'overview resolution stats count ticket 2 and include resolution time',
    overview?.resolution?.resolvedCount === 1 &&
      typeof overview.resolution.averageResolutionTimeMs === 'number' &&
      overview.resolution.averageResolutionTimeMs >= 0,
    overview?.resolution,
  );
  check(
    'overview dailyTrends defaults to 7 buckets with 5 created and 1 resolved',
    overview?.dailyTrends?.length === 7 &&
      sum(overview.dailyTrends, 'created') === 5 &&
      sum(overview.dailyTrends, 'resolved') === 1 &&
      overview.dailyTrends[6].date === new Date().toISOString().slice(0, 10),
    overview?.dailyTrends,
  );
  check(
    'overview generatedAt is a valid timestamp',
    !Number.isNaN(Date.parse(overview?.generatedAt ?? '')),
    overview?.generatedAt,
  );

  const overviewSecond = await api('GET', '/api/v1/analytics/overview', {
    user: admin,
  });
  expectOk('ADMIN reads cached analytics overview -> 200', overviewSecond);
  check(
    'cached overview response is identical (same generatedAt)',
    overviewSecond.data?.generatedAt === overview.generatedAt &&
      overviewSecond.data?.totalTickets === 5,
    {
      first: overview.generatedAt,
      second: overviewSecond.data?.generatedAt,
    },
  );

  const agentBaseline = await api('GET', '/api/v1/analytics/agents', {
    user: owner,
  });
  expectOk('OWNER reads agent analytics -> 200', agentBaseline);
  const agentBuckets = agentBaseline.data?.agents ?? [];
  const agentBucket = agentBuckets.find(
    (item) => item.agentId === accounts.agent.id,
  );
  const adminBucket = agentBuckets.find(
    (item) => item.agentId === accounts.admin.id,
  );
  check(
    'agent analytics has 3 unassigned tickets and buckets for agent + admin',
    agentBaseline.data?.unassignedTickets === 3 &&
      agentBuckets.length === 2 &&
      agentBucket?.name === accounts.agent.name &&
      agentBucket?.email === accounts.agent.email &&
      agentBucket?.total === 1 &&
      agentBucket?.inProgress === 1 &&
      agentBucket?.resolvedCount === 0 &&
      agentBucket?.averageResolutionTimeMs === null,
    agentBaseline.data,
  );
  check(
    'admin workload bucket reflects closed ticket 2 with resolution time',
    adminBucket?.name === accounts.admin.name &&
      adminBucket?.email === accounts.admin.email &&
      adminBucket?.total === 1 &&
      adminBucket?.closed === 1 &&
      adminBucket?.resolvedCount === 1 &&
      typeof adminBucket?.averageResolutionTimeMs === 'number' &&
      adminBucket.averageResolutionTimeMs >= 0,
    adminBucket,
  );

  const deptBaseline = await api('GET', '/api/v1/analytics/departments', {
    user: owner,
  });
  expectOk('OWNER reads department analytics -> 200', deptBaseline);
  const techBucket = deptBaseline.data?.departments?.find(
    (item) => item.departmentId === depts.tech.id,
  );
  const billingBucket = deptBaseline.data?.departments?.find(
    (item) => item.departmentId === depts.billing.id,
  );
  check(
    'department analytics: tech total 4 (3 open, 1 in progress), billing total 1 closed',
    deptBaseline.data?.unassignedTickets === 0 &&
      deptBaseline.data?.departments?.length === 2 &&
      techBucket?.name === 'Technical Support' &&
      techBucket?.isActive === true &&
      techBucket?.total === 4 &&
      techBucket?.open === 3 &&
      techBucket?.inProgress === 1 &&
      techBucket?.closed === 0 &&
      techBucket?.resolvedCount === 0 &&
      techBucket?.averageResolutionTimeMs === null &&
      billingBucket?.name === 'Billing' &&
      billingBucket?.isActive === true &&
      billingBucket?.total === 1 &&
      billingBucket?.closed === 1 &&
      billingBucket?.resolvedCount === 1 &&
      typeof billingBucket?.averageResolutionTimeMs === 'number',
    deptBaseline.data,
  );

  section('Analytics cache invalidation after ticket mutations');

  const t6Res = await api('POST', '/api/v1/tickets', {
    user: agent,
    body: {
      title: 'Analytics cache probe',
      description: 'Ticket created to verify analytics cache invalidation',
      priority: 'MEDIUM',
      departmentId: depts.tech.id,
      categoryId: ctx.cats.bug.id,
      customerId: accounts.customer2.id,
      tags: ['analytics'],
    },
  });
  expectOk('AGENT creates ticket 6 for analytics cache test -> 201', t6Res, 201);
  const t6 = t6Res.data;
  ctx.tickets.t6 = t6;
  check(
    'ticket 6 gets next sequence ACM-000006 with OPEN/MEDIUM/version 0',
    t6?.ticketNumber === 'ACM-000006' &&
      t6?.status === 'OPEN' &&
      t6?.priority === 'MEDIUM' &&
      t6?.version === 0 &&
      t6?.departmentId === depts.tech.id,
    t6,
  );

  const overviewAfterCreate = await api('GET', '/api/v1/analytics/overview', {
    user: owner,
  });
  expectOk('overview after ticket create -> 200', overviewAfterCreate);
  check(
    'overview cache invalidated by create: totals and MEDIUM priority updated',
    overviewAfterCreate.data?.totalTickets === 6 &&
      overviewAfterCreate.data?.deletedTickets === 0 &&
      overviewAfterCreate.data?.openTickets === 4 &&
      priorityCount(overviewAfterCreate.data, 'MEDIUM') === 1 &&
      sum(overviewAfterCreate.data?.dailyTrends, 'created') === 6 &&
      overviewAfterCreate.data?.generatedAt !== overview.generatedAt,
    overviewAfterCreate.data,
  );

  const agentsAfterCreate = await api('GET', '/api/v1/analytics/agents', {
    user: owner,
  });
  check(
    'agent analytics cache invalidated by create: unassignedTickets=4',
    agentsAfterCreate.data?.unassignedTickets === 4,
    agentsAfterCreate.data,
  );

  const deptsAfterCreate = await api('GET', '/api/v1/analytics/departments', {
    user: owner,
  });
  const techAfterCreate = deptsAfterCreate.data?.departments?.find(
    (item) => item.departmentId === depts.tech.id,
  );
  check(
    'department analytics cache invalidated by create: tech total=5 open=4',
    techAfterCreate?.total === 5 && techAfterCreate?.open === 4,
    techAfterCreate,
  );

  const deleteT6 = await api('DELETE', `/api/v1/tickets/${t6.id}`, {
    user: admin,
  });
  expectOk('ADMIN soft deletes ticket 6 -> 200', deleteT6);

  const overviewAfterDelete = await api('GET', '/api/v1/analytics/overview', {
    user: owner,
  });
  check(
    'overview cache invalidated by delete: deletedTickets=1 active=5 open=3',
    overviewAfterDelete.data?.totalTickets === 5 &&
      overviewAfterDelete.data?.deletedTickets === 1 &&
      overviewAfterDelete.data?.openTickets === 3 &&
      statusCount(overviewAfterDelete.data, 'OPEN') === 3 &&
      sum(overviewAfterDelete.data?.dailyTrends, 'created') === 5,
    overviewAfterDelete.data,
  );

  const agentsAfterDelete = await api('GET', '/api/v1/analytics/agents', {
    user: owner,
  });
  const deptsAfterDelete = await api(
    'GET',
    '/api/v1/analytics/departments',
    { user: owner },
  );
  check(
    'deleted ticket excluded from agent and department workload caches',
    agentsAfterDelete.data?.unassignedTickets === 3 &&
      deptsAfterDelete.data?.departments?.find(
        (item) => item.departmentId === depts.tech.id,
      )?.total === 4,
    { agents: agentsAfterDelete.data, departments: deptsAfterDelete.data },
  );

  const restoreT6 = await api(
    'PATCH',
    `/api/v1/tickets/${t6.id}/restore`,
    { user: admin },
  );
  expectOk('ADMIN restores ticket 6 -> 200', restoreT6);
  check(
    'restored ticket 6 clears deletion and increments version to 2',
    restoreT6.data?.deletedAt === null &&
      restoreT6.data?.deletedBy === null &&
      restoreT6.data?.version === 2 &&
      restoreT6.data?.status === 'OPEN',
    restoreT6.data,
  );
  ctx.tickets.t6 = restoreT6.data;

  const overviewAfterRestore = await api('GET', '/api/v1/analytics/overview', {
    user: owner,
  });
  const agentsAfterRestore = await api('GET', '/api/v1/analytics/agents', {
    user: owner,
  });
  check(
    'overview/agent caches invalidated by restore: active=6 deleted=0 unassigned=4',
    overviewAfterRestore.data?.totalTickets === 6 &&
      overviewAfterRestore.data?.deletedTickets === 0 &&
      overviewAfterRestore.data?.openTickets === 4 &&
      agentsAfterRestore.data?.unassignedTickets === 4,
    {
      overview: overviewAfterRestore.data,
      agents: agentsAfterRestore.data,
    },
  );

  section('Analytics cache invalidation after department status changes');

  const overviewBeforeDeptStatus = await api(
    'GET',
    '/api/v1/analytics/overview',
    { user: owner },
  );
  expectOk('overview available before department status change -> 200', overviewBeforeDeptStatus);

  const deactivateTech = await api(
    'PATCH',
    `/api/v1/departments/${depts.tech.id}/status`,
    { user: owner, body: { isActive: false } },
  );
  expectOk('OWNER deactivates Technical Support for analytics test -> 200', deactivateTech);
  check(
    'department marked inactive',
    deactivateTech.data?.isActive === false,
    deactivateTech.data,
  );

  const deptsAfterStatusChange = await api(
    'GET',
    '/api/v1/analytics/departments',
    { user: owner },
  );
  const techInactiveBucket = deptsAfterStatusChange.data?.departments?.find(
    (item) => item.departmentId === depts.tech.id,
  );
  check(
    'department analytics cache invalidated: tech row shows isActive=false and still counts tickets',
    techInactiveBucket?.isActive === false &&
      techInactiveBucket?.total === 5 &&
      techInactiveBucket?.open === 4 &&
      techInactiveBucket?.inProgress === 1,
    techInactiveBucket,
  );

  const customerDeptsInactive = await api('GET', '/api/v1/departments', {
    user: customer,
  });
  check(
    'customer active department list excludes inactive Technical Support',
    customerDeptsInactive.data?.length === 1 &&
      customerDeptsInactive.data[0].id === depts.billing.id,
    customerDeptsInactive.data,
  );

  const reactivateTech = await api(
    'PATCH',
    `/api/v1/departments/${depts.tech.id}/status`,
    { user: owner, body: { isActive: true } },
  );
  expectOk('OWNER reactivates Technical Support -> 200', reactivateTech);

  const deptsAfterReactivate = await api(
    'GET',
    '/api/v1/analytics/departments',
    { user: owner },
  );
  const customerDeptsActive = await api('GET', '/api/v1/departments', {
    user: customer,
  });
  check(
    'department analytics cache reacts to reactivation and customer list returns both departments',
    deptsAfterReactivate.data?.departments?.find(
      (item) => item.departmentId === depts.tech.id,
    )?.isActive === true && customerDeptsActive.data?.length === 2,
    {
      analytics: deptsAfterReactivate.data,
      departments: customerDeptsActive.data,
    },
  );
}
