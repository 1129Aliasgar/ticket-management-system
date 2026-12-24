import {
  api,
  check,
  expectError,
  expectOk,
  section,
} from './lib.mjs';

function sum(items, field) {
  return (items ?? []).reduce((total, item) => total + (item[field] ?? 0), 0);
}

export async function suiteTenant(ctx) {
  const { accounts, sessions, orgs, depts, cats, members } = ctx;
  const owner = sessions.owner;
  const agent = sessions.agent;
  const outsider = sessions.outsider;
  const orgA = orgs.a;
  const orgB = orgs.b;

  section('Tenant isolation while owner is active in organization B');

  const ownerSwitchB = await api(
    'POST',
    `/api/v1/organizations/${orgB.id}/switch`,
    { user: owner },
  );
  expectOk('owner switches active organization to B -> 200', ownerSwitchB);
  const ownerMeB = await api('GET', '/api/v1/auth/me', { user: owner });
  check(
    'owner session activeOrganizationId is B',
    ownerMeB.data?.activeOrganizationId === orgB.id,
    ownerMeB.data,
  );

  const ownerTicketsB = await api('GET', '/api/v1/tickets', { user: owner });
  expectOk('OWNER lists tickets in organization B -> 200', ownerTicketsB);
  check(
    'organization B ticket list is empty',
    ownerTicketsB.data?.total === 0 && ownerTicketsB.data?.items?.length === 0,
    ownerTicketsB.data,
  );

  const ownerTicketFromA = await api(
    'GET',
    `/api/v1/tickets/${ctx.tickets.t1.id}`,
    { user: owner },
  );
  expectError(
    'organization A ticket is 404 while active organization is B',
    ownerTicketFromA,
    404,
  );

  const ownerDeptsB = await api('GET', '/api/v1/departments', {
    user: owner,
  });
  const ownerCatsB = await api('GET', '/api/v1/categories', {
    user: owner,
  });
  check(
    'organization B department and category lists are empty',
    ownerDeptsB.status === 200 &&
      ownerDeptsB.data?.length === 0 &&
      ownerCatsB.status === 200 &&
      ownerCatsB.data?.length === 0,
    { departments: ownerDeptsB.data, categories: ownerCatsB.data },
  );

  const ownerDeptFromA = await api(
    'GET',
    `/api/v1/departments/${depts.tech.id}`,
    { user: owner },
  );
  expectError(
    'organization A department is 404 while active organization is B',
    ownerDeptFromA,
    404,
  );

  const ownerOverviewB = await api('GET', '/api/v1/analytics/overview', {
    user: owner,
  });
  expectOk('OWNER reads analytics overview for organization B -> 200', ownerOverviewB);
  check(
    'organization B analytics overview is all zeros with 7 daily buckets',
    ownerOverviewB.data?.totalTickets === 0 &&
      ownerOverviewB.data?.deletedTickets === 0 &&
      [
        'openTickets',
        'inProgressTickets',
        'resolvedTickets',
        'closedTickets',
        'reopenedTickets',
      ].every((key) => ownerOverviewB.data?.[key] === 0) &&
      ownerOverviewB.data?.statusDistribution?.length === 5 &&
      ownerOverviewB.data.statusDistribution.every((item) => item.count === 0) &&
      ownerOverviewB.data?.priorityDistribution?.length === 4 &&
      ownerOverviewB.data.priorityDistribution.every((item) => item.count === 0) &&
      ownerOverviewB.data?.resolution?.resolvedCount === 0 &&
      ownerOverviewB.data?.resolution?.averageResolutionTimeMs === null &&
      ownerOverviewB.data?.dailyTrends?.length === 7 &&
      sum(ownerOverviewB.data.dailyTrends, 'created') === 0 &&
      sum(ownerOverviewB.data.dailyTrends, 'resolved') === 0,
    ownerOverviewB.data,
  );

  const ownerAgentsB = await api('GET', '/api/v1/analytics/agents', {
    user: owner,
  });
  const ownerDeptsAnalyticsB = await api(
    'GET',
    '/api/v1/analytics/departments',
    { user: owner },
  );
  check(
    'organization B agent and department analytics are empty',
    ownerAgentsB.status === 200 &&
      ownerAgentsB.data?.agents?.length === 0 &&
      ownerAgentsB.data?.unassignedTickets === 0 &&
      ownerDeptsAnalyticsB.status === 200 &&
      ownerDeptsAnalyticsB.data?.departments?.length === 0 &&
      ownerDeptsAnalyticsB.data?.unassignedTickets === 0,
    { agents: ownerAgentsB.data, departments: ownerDeptsAnalyticsB.data },
  );

  const ownerAuditB = await api('GET', '/api/v1/audit-logs?limit=100', {
    user: owner,
  });
  check(
    'organization B audit log does not expose organization A records',
    ownerAuditB.status === 200 &&
      ownerAuditB.data?.total === 2 &&
      ownerAuditB.data.items.every((entry) => entry.organizationId === orgB.id),
    ownerAuditB.data,
  );

  const crossTenantCreate = await api('POST', '/api/v1/tickets', {
    user: owner,
    body: {
      title: 'Cross tenant ticket attempt',
      description: 'Uses departments from organization A while active in B',
      priority: 'LOW',
      departmentId: depts.tech.id,
      categoryId: cats.bug.id,
    },
  });
  expectError(
    'creating ticket in B with organization A department -> 400',
    crossTenantCreate,
    400,
    'Department',
  );

  const outsiderTicketsB = await api('GET', '/api/v1/tickets', {
    user: outsider,
  });
  check(
    'outsider AGENT active in B sees an empty ticket list',
    outsiderTicketsB.status === 200 && outsiderTicketsB.data?.total === 0,
    outsiderTicketsB.data,
  );

  const ownerSwitchA = await api(
    'POST',
    `/api/v1/organizations/${orgA.id}/switch`,
    { user: owner },
  );
  expectOk('owner switches active organization back to A -> 200', ownerSwitchA);
  const ownerTicketsA = await api('GET', '/api/v1/tickets?limit=100', {
    user: owner,
  });
  check(
    'owner returns to organization A and sees six active tickets',
    ownerTicketsA.status === 200 &&
      ownerTicketsA.data?.total === 6 &&
      ownerTicketsA.data.items.some((item) => item.id === ctx.tickets.t1.id),
    ownerTicketsA.data,
  );

  section('Organization deactivation blocks tenant routes for all members');

  const deactivateB = await api(
    'PATCH',
    `/api/v1/organizations/${orgB.id}/status`,
    { user: owner, body: { isActive: false } },
  );
  expectOk('OWNER deactivates organization B -> 200', deactivateB);
  check(
    'organization B is marked inactive',
    deactivateB.data?.isActive === false && deactivateB.data?.role === 'OWNER',
    deactivateB.data,
  );

  for (const path of [
    '/api/v1/tickets',
    '/api/v1/departments',
    '/api/v1/categories',
    '/api/v1/analytics/overview',
  ]) {
    const blocked = await api('GET', path, { user: outsider });
    expectError(
      `outsider active in deactivated B gets 403 on ${path}`,
      blocked,
      403,
      'Organization is inactive',
    );
  }

  const outsiderMeInactiveOrg = await api('GET', '/api/v1/auth/me', {
    user: outsider,
  });
  check(
    'deactivated organization does not destroy the outsider session',
    outsiderMeInactiveOrg.status === 200 &&
      outsiderMeInactiveOrg.data?.activeOrganizationId === orgB.id,
    outsiderMeInactiveOrg.data,
  );

  const outsiderOrgsInactive = await api('GET', '/api/v1/organizations', {
    user: outsider,
  });
  check(
    'outsider organization list still includes inactive B with AGENT role',
    outsiderOrgsInactive.status === 200 &&
      outsiderOrgsInactive.data?.length === 1 &&
      outsiderOrgsInactive.data[0].id === orgB.id &&
      outsiderOrgsInactive.data[0].isActive === false &&
      outsiderOrgsInactive.data[0].role === 'AGENT',
    outsiderOrgsInactive.data,
  );

  const outsiderSwitchInactive = await api(
    'POST',
    `/api/v1/organizations/${orgB.id}/switch`,
    { user: outsider },
  );
  expectError(
    'outsider cannot switch to inactive organization B -> 403',
    outsiderSwitchInactive,
    403,
    'Organization is inactive',
  );

  const reactivateB = await api(
    'PATCH',
    `/api/v1/organizations/${orgB.id}/status`,
    { user: owner, body: { isActive: true } },
  );
  expectOk('OWNER reactivates organization B -> 200', reactivateB);
  check(
    'organization B active again',
    reactivateB.data?.isActive === true,
    reactivateB.data,
  );

  const outsiderTicketsRestored = await api('GET', '/api/v1/tickets', {
    user: outsider,
  });
  check(
    'tenant routes work again for outsider after organization reactivation',
    outsiderTicketsRestored.status === 200 &&
      outsiderTicketsRestored.data?.total === 0,
    outsiderTicketsRestored.data,
  );

  section('Membership removal clears active organization and departments');

  const removeOutsider = await api(
    'DELETE',
    `/api/v1/organizations/${orgB.id}/members/${members.outsiderB.id}`,
    { user: owner },
  );
  expectOk('OWNER deactivates outsider membership in B -> 200', removeOutsider);
  check(
    'outsider membership response is inactive with deactivatedAt and cleared departments',
    removeOutsider.data?.id === members.outsiderB.id &&
      removeOutsider.data?.organizationId === orgB.id &&
      removeOutsider.data?.userId === accounts.outsider.id &&
      removeOutsider.data?.role === 'AGENT' &&
      removeOutsider.data?.isActive === false &&
      removeOutsider.data?.deactivatedAt !== null &&
      Array.isArray(removeOutsider.data?.departmentIds) &&
      removeOutsider.data.departmentIds.length === 0,
    removeOutsider.data,
  );

  const outsiderMeAfterRemoval = await api('GET', '/api/v1/auth/me', {
    user: outsider,
  });
  check(
    'outsider session activeOrganizationId is cleared after membership removal',
    outsiderMeAfterRemoval.status === 200 &&
      outsiderMeAfterRemoval.data?.activeOrganizationId === null,
    outsiderMeAfterRemoval.data,
  );

  const outsiderTicketsAfterRemoval = await api('GET', '/api/v1/tickets', {
    user: outsider,
  });
  expectError(
    'outsider without active organization gets 403 on tenant route',
    outsiderTicketsAfterRemoval,
    403,
    'No active organization selected',
  );

  const outsiderOrgsAfterRemoval = await api('GET', '/api/v1/organizations', {
    user: outsider,
  });
  check(
    'outsider organization list is empty after membership removal',
    outsiderOrgsAfterRemoval.status === 200 &&
      outsiderOrgsAfterRemoval.data?.length === 0,
    outsiderOrgsAfterRemoval.data,
  );

  const outsiderMembersAfterRemoval = await api(
    'GET',
    `/api/v1/organizations/${orgB.id}/members`,
    { user: outsider },
  );
  expectError(
    'removed outsider cannot list organization B members -> 403',
    outsiderMembersAfterRemoval,
    403,
  );

  const outsiderSwitchAfterRemoval = await api(
    'POST',
    `/api/v1/organizations/${orgB.id}/switch`,
    { user: outsider },
  );
  expectError(
    'removed outsider cannot switch to organization B -> 403',
    outsiderSwitchAfterRemoval,
    403,
  );

  const bMembersActiveAfterRemoval = await api(
    'GET',
    `/api/v1/organizations/${orgB.id}/members`,
    { user: owner },
  );
  const bMembersAllAfterRemoval = await api(
    'GET',
    `/api/v1/organizations/${orgB.id}/members?includeInactive=true`,
    { user: owner },
  );
  check(
    'organization B active member list excludes removed outsider while includeInactive shows them inactive',
    bMembersActiveAfterRemoval.status === 200 &&
      bMembersActiveAfterRemoval.data?.length === 1 &&
      bMembersActiveAfterRemoval.data[0].userId === accounts.owner.id &&
      bMembersAllAfterRemoval.status === 200 &&
      bMembersAllAfterRemoval.data?.length === 2 &&
      bMembersAllAfterRemoval.data.some(
        (member) =>
          member.id === members.outsiderB.id &&
          member.isActive === false &&
          member.deactivatedAt !== null,
      ),
    {
      active: bMembersActiveAfterRemoval.data,
      all: bMembersAllAfterRemoval.data,
    },
  );

  const readdOutsider = await api(
    'POST',
    `/api/v1/organizations/${orgB.id}/members`,
    {
      user: owner,
      body: { email: accounts.outsider.email, role: 'AGENT' },
    },
  );
  expectOk('OWNER re-adds outsider to B (reactivates membership) -> 201', readdOutsider, 201);
  check(
    're-added outsider membership is reactivated with supplied role and no departments',
    readdOutsider.data?.id === members.outsiderB.id &&
      readdOutsider.data?.userId === accounts.outsider.id &&
      readdOutsider.data?.role === 'AGENT' &&
      readdOutsider.data?.isActive === true &&
      readdOutsider.data?.deactivatedAt === null &&
      readdOutsider.data?.departmentIds?.length === 0,
    readdOutsider.data,
  );

  const outsiderSwitchBack = await api(
    'POST',
    `/api/v1/organizations/${orgB.id}/switch`,
    { user: outsider },
  );
  expectOk('re-added outsider switches to organization B -> 200', outsiderSwitchBack);
  const outsiderMeBack = await api('GET', '/api/v1/auth/me', {
    user: outsider,
  });
  check(
    're-added outsider has active organization B in session',
    outsiderMeBack.data?.activeOrganizationId === orgB.id,
    outsiderMeBack.data,
  );

  section('Agent membership removal clears department assignments and session tenant');

  const techBeforeRemoval = await api(
    'GET',
    `/api/v1/departments/${depts.tech.id}`,
    { user: agent },
  );
  check(
    'agent is listed in Technical Support before membership removal',
    techBeforeRemoval.status === 200 &&
      techBeforeRemoval.data?.agentIds?.includes(accounts.agent.id),
    techBeforeRemoval.data,
  );

  const removeAgent = await api(
    'DELETE',
    `/api/v1/organizations/${orgA.id}/members/${members.agent.id}`,
    { user: owner },
  );
  expectOk('OWNER deactivates agent membership in A -> 200', removeAgent);
  check(
    'agent membership deactivation clears department assignments',
    removeAgent.data?.id === members.agent.id &&
      removeAgent.data?.userId === accounts.agent.id &&
      removeAgent.data?.isActive === false &&
      removeAgent.data?.deactivatedAt !== null &&
      Array.isArray(removeAgent.data?.departmentIds) &&
      removeAgent.data.departmentIds.length === 0,
    removeAgent.data,
  );

  const agentMeAfterRemoval = await api('GET', '/api/v1/auth/me', {
    user: agent,
  });
  check(
    'agent session activeOrganizationId is cleared after removal',
    agentMeAfterRemoval.data?.activeOrganizationId === null,
    agentMeAfterRemoval.data,
  );

  const agentTicketsAfterRemoval = await api('GET', '/api/v1/tickets', {
    user: agent,
  });
  expectError(
    'removed agent gets 403 No active organization on tickets -> 403',
    agentTicketsAfterRemoval,
    403,
    'No active organization selected',
  );

  const agentOrgsAfterRemoval = await api('GET', '/api/v1/organizations', {
    user: agent,
  });
  check(
    'removed agent organization list is empty',
    agentOrgsAfterRemoval.status === 200 &&
      agentOrgsAfterRemoval.data?.length === 0,
    agentOrgsAfterRemoval.data,
  );

  const techAfterRemoval = await api(
    'GET',
    `/api/v1/departments/${depts.tech.id}`,
    { user: owner },
  );
  check(
    'active department agent list no longer includes removed agent',
    techAfterRemoval.status === 200 &&
      !techAfterRemoval.data?.agentIds?.includes(accounts.agent.id),
    techAfterRemoval.data,
  );

  const aMembersActive = await api(
    'GET',
    `/api/v1/organizations/${orgA.id}/members`,
    { user: owner },
  );
  const aMembersAll = await api(
    'GET',
    `/api/v1/organizations/${orgA.id}/members?includeInactive=true`,
    { user: owner },
  );
  check(
    'organization A active member list has 4 and includeInactive has 5 with agent inactive',
    aMembersActive.status === 200 &&
      aMembersActive.data?.length === 4 &&
      !aMembersActive.data.some((member) => member.userId === accounts.agent.id) &&
      aMembersAll.status === 200 &&
      aMembersAll.data?.length === 5 &&
      aMembersAll.data.some(
        (member) =>
          member.id === members.agent.id &&
          member.isActive === false &&
          member.departmentIds?.length === 0,
      ),
    { active: aMembersActive.data, all: aMembersAll.data },
  );

  const readdAgent = await api(
    'POST',
    `/api/v1/organizations/${orgA.id}/members`,
    {
      user: owner,
      body: { email: accounts.agent.email, role: 'ADMIN' },
    },
  );
  expectOk('OWNER re-adds agent with role ADMIN -> 201', readdAgent, 201);
  check(
    'reactivated agent membership takes supplied ADMIN role and resets departments',
    readdAgent.data?.id === members.agent.id &&
      readdAgent.data?.userId === accounts.agent.id &&
      readdAgent.data?.role === 'ADMIN' &&
      readdAgent.data?.isActive === true &&
      readdAgent.data?.deactivatedAt === null &&
      readdAgent.data?.departmentIds?.length === 0,
    readdAgent.data,
  );

  const agentSwitchBack = await api(
    'POST',
    `/api/v1/organizations/${orgA.id}/switch`,
    { user: agent },
  );
  expectOk('re-added agent switches active organization to A -> 200', agentSwitchBack);
  const agentMeBack = await api('GET', '/api/v1/auth/me', { user: agent });
  check(
    're-added agent session active organization is A',
    agentMeBack.data?.activeOrganizationId === orgA.id,
    agentMeBack.data,
  );

  const agentTicketsBack = await api('GET', '/api/v1/tickets?limit=100', {
    user: agent,
  });
  check(
    're-added agent (now ADMIN) can list six tickets again',
    agentTicketsBack.status === 200 && agentTicketsBack.data?.total === 6,
    agentTicketsBack.data,
  );

  const techAfterReadd = await api(
    'GET',
    `/api/v1/departments/${depts.tech.id}`,
    { user: agent },
  );
  check(
    'reactivated membership does not regain previous department assignments automatically',
    techAfterReadd.status === 200 &&
      !techAfterReadd.data?.agentIds?.includes(accounts.agent.id),
    techAfterReadd.data,
  );

  section('Cross-tenant access and audit records after membership lifecycle');

  const outsiderT1 = await api('GET', `/api/v1/tickets/${ctx.tickets.t1.id}`, {
    user: outsider,
  });
  expectError('outsider in B gets 404 for organization A ticket -> 404', outsiderT1, 404);

  const outsiderDeptA = await api(
    'GET',
    `/api/v1/departments/${depts.tech.id}`,
    { user: outsider },
  );
  expectError(
    'outsider in B gets 404 for organization A department -> 404',
    outsiderDeptA,
    404,
  );

  const outsiderCatA = await api(
    'GET',
    `/api/v1/categories/${cats.bug.id}`,
    { user: outsider },
  );
  expectError(
    'outsider in B gets 404 for organization A category -> 404',
    outsiderCatA,
    404,
  );

  const outsiderMembersA = await api(
    'GET',
    `/api/v1/organizations/${orgA.id}/members`,
    { user: outsider },
  );
  expectError(
    'outsider in B cannot list organization A members -> 403',
    outsiderMembersA,
    403,
  );

  const outsiderOrgA = await api('GET', `/api/v1/organizations/${orgA.id}`, {
    user: outsider,
  });
  expectError(
    'outsider in B cannot read organization A -> 403',
    outsiderOrgA,
    403,
  );

  const outsiderOverviewB = await api('GET', '/api/v1/analytics/overview', {
    user: outsider,
  });
  check(
    'outsider analytics in B remain zero after reactivation',
    outsiderOverviewB.status === 200 &&
      outsiderOverviewB.data?.totalTickets === 0,
    outsiderOverviewB.data,
  );

  const agentDeactivationAudit = await api(
    'GET',
    '/api/v1/audit-logs?resourceType=membership&action=membership.deactivated&limit=100',
    { user: owner },
  );
  expectOk('OWNER reads membership.deactivated audit logs in A -> 200', agentDeactivationAudit);
  const agentDeactivationEntry = agentDeactivationAudit.data?.items?.find(
    (entry) => entry.resourceId === members.agent.id,
  );
  check(
    'organization A audit log records agent membership deactivation by owner',
    agentDeactivationAudit.data?.total === 1 &&
      agentDeactivationEntry?.actorId === accounts.owner.id &&
      agentDeactivationEntry?.changes?.userId === accounts.agent.id &&
      agentDeactivationEntry?.changes?.before?.isActive === true &&
      agentDeactivationEntry?.changes?.after?.isActive === false &&
      agentDeactivationEntry?.changes?.before?.role === 'AGENT',
    agentDeactivationAudit.data,
  );

  const agentReactivationAudit = await api(
    'GET',
    '/api/v1/audit-logs?resourceType=membership&action=membership.reactivated&limit=100',
    { user: owner },
  );
  expectOk('OWNER reads membership.reactivated audit logs in A -> 200', agentReactivationAudit);
  const agentReactivationEntry = agentReactivationAudit.data?.items?.find(
    (entry) => entry.resourceId === members.agent.id,
  );
  check(
    'organization A audit log records agent reactivation with new ADMIN role',
    agentReactivationAudit.data?.total === 1 &&
      agentReactivationEntry?.actorId === accounts.owner.id &&
      agentReactivationEntry?.changes?.userId === accounts.agent.id &&
      agentReactivationEntry?.changes?.before?.role === 'AGENT' &&
      agentReactivationEntry?.changes?.before?.isActive === false &&
      agentReactivationEntry?.changes?.after?.role === 'ADMIN' &&
      agentReactivationEntry?.changes?.after?.isActive === true,
    agentReactivationAudit.data,
  );

  const ownerSwitchBForAudit = await api(
    'POST',
    `/api/v1/organizations/${orgB.id}/switch`,
    { user: owner },
  );
  expectOk('owner switches to B for lifecycle audit verification -> 200', ownerSwitchBForAudit);

  const orgBLogsFinal = await api('GET', '/api/v1/audit-logs?limit=100', {
    user: owner,
  });
  const orgBLogs = orgBLogsFinal.data?.items ?? [];
  check(
    'organization B audit log records its org/status lifecycle and member add/deactivate/reactivate',
    orgBLogsFinal.status === 200 &&
      orgBLogsFinal.data?.total === 6 &&
      orgBLogs.length === 6 &&
      orgBLogs.every((entry) => entry.organizationId === orgB.id) &&
      [
        'organization.created',
        'organization.status_changed',
        'membership.added',
        'membership.deactivated',
        'membership.reactivated',
      ].every((action) => orgBLogs.some((entry) => entry.action === action)) &&
      orgBLogs
        .filter((entry) => entry.resourceId === members.outsiderB.id)
        .map((entry) => entry.action)
        .sort()
        .join(',') ===
        'membership.added,membership.deactivated,membership.reactivated',
    orgBLogsFinal.data,
  );

  const outsiderLifecycleAudit = await api(
    'GET',
    `/api/v1/audit-logs?resourceType=membership&resourceId=${members.outsiderB.id}&limit=100`,
    { user: owner },
  );
  check(
    'organization B outsider membership audit filter returns added/deactivated/reactivated',
    outsiderLifecycleAudit.status === 200 &&
      outsiderLifecycleAudit.data?.total === 3 &&
      outsiderLifecycleAudit.data.items.every(
        (entry) =>
          entry.organizationId === orgB.id &&
          entry.actorId === accounts.owner.id &&
          entry.resourceId === members.outsiderB.id,
      ),
    outsiderLifecycleAudit.data,
  );

  const orgBDeactivationEntry = orgBLogs.find(
    (entry) => entry.action === 'membership.deactivated',
  );
  check(
    'organization B deactivation audit shows role and active flag transition',
    orgBDeactivationEntry?.changes?.before?.isActive === true &&
      orgBDeactivationEntry?.changes?.after?.isActive === false &&
      orgBDeactivationEntry?.changes?.userId === accounts.outsider.id,
    orgBDeactivationEntry,
  );

  const ownerSwitchAFinal = await api(
    'POST',
    `/api/v1/organizations/${orgA.id}/switch`,
    { user: owner },
  );
  expectOk('owner switches active organization back to A -> 200', ownerSwitchAFinal);
  const ownerMeFinal = await api('GET', '/api/v1/auth/me', { user: owner });
  check(
    'owner finishes tenant suite active in organization A',
    ownerMeFinal.data?.activeOrganizationId === orgA.id,
    ownerMeFinal.data,
  );
}
