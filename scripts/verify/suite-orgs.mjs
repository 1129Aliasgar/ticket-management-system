import {
  api,
  check,
  expectError,
  expectOk,
  section,
} from './lib.mjs';

const HEX24 = /^[0-9a-f]{24}$/i;

export async function suiteOrgs(ctx) {
  const { accounts, sessions } = ctx;
  const owner = sessions.owner;
  ctx.orgs = {};
  ctx.members = {};

  section('CSRF enforcement and organization creation');

  const noCsrfOrg = await api('POST', '/api/v1/organizations', {
    user: owner,
    body: { name: 'No CSRF Org' },
    csrf: false,
  });
  expectError(
    'POST /organizations without CSRF token -> 403',
    noCsrfOrg,
    403,
    'CSRF',
  );

  const wrongCsrfOrg = await api('POST', '/api/v1/organizations', {
    user: owner,
    body: { name: 'Wrong CSRF Org' },
    csrf: 'f'.repeat(64),
  });
  expectError(
    'POST /organizations with wrong CSRF token -> 403',
    wrongCsrfOrg,
    403,
    'CSRF',
  );

  const badOriginOrg = await api('POST', '/api/v1/organizations', {
    user: owner,
    body: { name: 'Bad Origin Org' },
    origin: 'http://evil.example',
  });
  expectError(
    'POST /organizations with disallowed Origin -> 403',
    badOriginOrg,
    403,
    'Origin not allowed',
  );

  const badTzOrg = await api('POST', '/api/v1/organizations', {
    user: owner,
    body: { name: 'Bad TZ Org', settings: { timezone: 'Mars/Olympus' } },
  });
  expectError(
    'organization with invalid timezone -> 400',
    badTzOrg,
    400,
    'timezone',
  );

  const shortOrg = await api('POST', '/api/v1/organizations', {
    user: owner,
    body: { name: 'A' },
  });
  expectError('organization with too-short name -> 400', shortOrg, 400);

  const nestedBad = await api('POST', '/api/v1/organizations', {
    user: owner,
    body: { name: 'Nested Bad Org', settings: { unknownSetting: true } },
  });
  expectError('nested unknown settings field rejected -> 400', nestedBad, 400);

  const orgARes = await api('POST', '/api/v1/organizations', {
    user: owner,
    origin: null,
    body: {
      name: 'Acme Support',
      description: 'Customer support workspace',
      settings: {
        timezone: 'America/New_York',
        ticketNumberPrefix: 'ACM',
        defaultPriority: 'HIGH',
      },
    },
  });
  expectOk(
    'owner creates organization A without Origin header (non-browser client) -> 201',
    orgARes,
    201,
  );
  const orgA = orgARes.data;
  ctx.orgs.a = orgA;
  check(
    'organization A response has slug, OWNER role, and custom settings',
    HEX24.test(orgA?.id) &&
      orgA.name === 'Acme Support' &&
      orgA.slug === 'acme-support' &&
      orgA.description === 'Customer support workspace' &&
      orgA.isActive === true &&
      orgA.role === 'OWNER' &&
      orgA.settings?.timezone === 'America/New_York' &&
      orgA.settings?.ticketNumberPrefix === 'ACM' &&
      orgA.settings?.defaultPriority === 'HIGH',
    orgA,
  );

  const meAfterOrgA = await api('GET', '/api/v1/auth/me', { user: owner });
  check(
    'creating an organization sets it as the active organization in the session',
    meAfterOrgA.data?.activeOrganizationId === orgA.id,
    meAfterOrgA.data,
  );

  const orgBRes = await api('POST', '/api/v1/organizations', {
    user: owner,
    body: { name: 'Beta Corp' },
  });
  expectOk('owner creates organization B -> 201', orgBRes, 201);
  const orgB = orgBRes.data;
  ctx.orgs.b = orgB;
  check(
    'organization B gets generated slug and default settings',
    orgB?.name === 'Beta Corp' &&
      orgB.slug === 'beta-corp' &&
      orgB.role === 'OWNER' &&
      orgB.settings?.timezone === 'UTC' &&
      orgB.settings?.ticketNumberPrefix === 'TKT' &&
      orgB.settings?.defaultPriority === 'MEDIUM',
    orgB,
  );
  const meAfterOrgB = await api('GET', '/api/v1/auth/me', { user: owner });
  check(
    'newest organization becomes active org',
    meAfterOrgB.data?.activeOrganizationId === orgB.id,
    meAfterOrgB.data,
  );

  const ownerOrgs = await api('GET', '/api/v1/organizations', { user: owner });
  expectOk('GET /organizations -> 200', ownerOrgs);
  check(
    'owner sees both organizations with OWNER role',
    ownerOrgs.data?.length === 2 &&
      ownerOrgs.data.every((org) => org.role === 'OWNER') &&
      [orgA.id, orgB.id].every((id) =>
        ownerOrgs.data.some((org) => org.id === id),
      ),
    ownerOrgs.data,
  );

  section('Switching active organization');

  const invalidSwitch = await api(
    'POST',
    '/api/v1/organizations/not-an-id/switch',
    { user: owner },
  );
  expectError('switch with invalid organization id -> 400', invalidSwitch, 400);

  const missingSwitch = await api(
    'POST',
    '/api/v1/organizations/000000000000000000000000/switch',
    { user: owner },
  );
  expectError('switch to nonexistent organization -> 404', missingSwitch, 404);

  const switchA = await api(
    'POST',
    `/api/v1/organizations/${orgA.id}/switch`,
    { user: owner },
  );
  expectOk('owner switches back to organization A -> 200', switchA);
  check(
    'switch response includes activeOrganizationId and organization record',
    switchA.data?.activeOrganizationId === orgA.id &&
      switchA.data?.organization?.id === orgA.id &&
      switchA.data?.organization?.role === 'OWNER',
    switchA.data,
  );
  const meOnA = await api('GET', '/api/v1/auth/me', { user: owner });
  check(
    'session active organization is A after switch',
    meOnA.data?.activeOrganizationId === orgA.id,
    meOnA.data,
  );

  section('Memberships and tenant access');

  const addSpecs = [
    ['admin', 'admin', 'ADMIN'],
    ['agent', 'agent', 'AGENT'],
    ['customer', 'customer', 'CUSTOMER'],
    ['customer2', 'customer2', 'CUSTOMER'],
  ];

  for (const [memberKey, accountKey, role] of addSpecs) {
    const res = await api('POST', `/api/v1/organizations/${orgA.id}/members`, {
      user: owner,
      body: { email: accounts[accountKey].email, role },
    });
    expectOk(`add ${memberKey} to organization A -> 201`, res, 201);
    const member = res.data;
    ctx.members[memberKey] = member;
    check(
      `${memberKey} membership has correct user, role, active flag, no departments`,
      HEX24.test(member?.id) &&
        member.userId === accounts[accountKey].id &&
        member.organizationId === orgA.id &&
        member.role === role &&
        member.isActive === true &&
        member.email === accounts[accountKey].email &&
        Array.isArray(member.departmentIds) &&
        member.departmentIds.length === 0 &&
        member.deactivatedAt === null,
      member,
    );
  }

  const outsiderAdd = await api(
    'POST',
    `/api/v1/organizations/${orgB.id}/members`,
    {
      user: owner,
      body: { email: accounts.outsider.email, role: 'AGENT' },
    },
  );
  expectOk('add outsider as AGENT to organization B -> 201', outsiderAdd, 201);
  ctx.members.outsiderB = outsiderAdd.data;
  check(
    'outsider membership is scoped to organization B',
    outsiderAdd.data?.organizationId === orgB.id &&
      outsiderAdd.data?.role === 'AGENT' &&
      outsiderAdd.data?.userId === accounts.outsider.id,
    outsiderAdd.data,
  );

  const dupMember = await api(
    'POST',
    `/api/v1/organizations/${orgA.id}/members`,
    {
      user: owner,
      body: { email: accounts.admin.email, role: 'AGENT' },
    },
  );
  expectError('adding an existing member -> 409', dupMember, 409);

  const unknownMember = await api(
    'POST',
    `/api/v1/organizations/${orgA.id}/members`,
    {
      user: owner,
      body: { email: 'ghost@verify.test', role: 'AGENT' },
    },
  );
  expectError('adding a non-existent user -> 404', unknownMember, 404);

  const badRoleAdd = await api(
    'POST',
    `/api/v1/organizations/${orgA.id}/members`,
    {
      user: owner,
      body: { email: accounts.outsider.email, role: 'SUPERADMIN' },
    },
  );
  expectError('adding member with invalid role -> 400', badRoleAdd, 400);

  const agentAdd = await api('POST', `/api/v1/organizations/${orgA.id}/members`, {
    user: sessions.agent,
    body: { email: accounts.outsider.email, role: 'AGENT' },
  });
  expectError('AGENT cannot add members -> 403', agentAdd, 403);

  const customerAdd = await api(
    'POST',
    `/api/v1/organizations/${orgA.id}/members`,
    {
      user: sessions.customer,
      body: { email: accounts.outsider.email, role: 'CUSTOMER' },
    },
  );
  expectError('CUSTOMER cannot add members -> 403', customerAdd, 403);

  const adminAddOwner = await api(
    'POST',
    `/api/v1/organizations/${orgA.id}/members`,
    {
      user: sessions.admin,
      body: { email: accounts.outsider.email, role: 'OWNER' },
    },
  );
  expectError('ADMIN cannot grant OWNER role -> 403', adminAddOwner, 403);

  const adminAddAdmin = await api(
    'POST',
    `/api/v1/organizations/${orgA.id}/members`,
    {
      user: sessions.admin,
      body: { email: accounts.outsider.email, role: 'ADMIN' },
    },
  );
  expectError('ADMIN cannot grant ADMIN role -> 403', adminAddAdmin, 403);

  section('Switching member sessions into their organizations');

  const expectedRoles = {
    admin: 'ADMIN',
    agent: 'AGENT',
    customer: 'CUSTOMER',
    customer2: 'CUSTOMER',
  };

  for (const [key, role] of Object.entries(expectedRoles)) {
    const res = await api(
      'POST',
      `/api/v1/organizations/${orgA.id}/switch`,
      { user: sessions[key] },
    );
    expectOk(`${key} switches active organization to A -> 200`, res);
    check(
      `${key} session active org is A with role ${role}`,
      res.data?.activeOrganizationId === orgA.id &&
        res.data?.organization?.id === orgA.id &&
        res.data?.organization?.role === role,
      res.data,
    );
  }

  const outsiderSwitch = await api(
    'POST',
    `/api/v1/organizations/${orgB.id}/switch`,
    { user: sessions.outsider },
  );
  expectOk('outsider switches active organization to B -> 200', outsiderSwitch);

  const customerSwitchToB = await api(
    'POST',
    `/api/v1/organizations/${orgB.id}/switch`,
    { user: sessions.customer },
  );
  expectError(
    'customer cannot switch to an organization they do not belong to -> 403',
    customerSwitchToB,
    403,
  );

  const customerOrgs = await api('GET', '/api/v1/organizations', {
    user: sessions.customer,
  });
  check(
    'customer organization list only contains organization A with CUSTOMER role',
    customerOrgs.data?.length === 1 &&
      customerOrgs.data[0].id === orgA.id &&
      customerOrgs.data[0].role === 'CUSTOMER',
    customerOrgs.data,
  );

  const outsiderOrgs = await api('GET', '/api/v1/organizations', {
    user: sessions.outsider,
  });
  check(
    'outsider organization list only contains organization B with AGENT role',
    outsiderOrgs.data?.length === 1 &&
      outsiderOrgs.data[0].id === orgB.id &&
      outsiderOrgs.data[0].role === 'AGENT',
    outsiderOrgs.data,
  );

  section('Member listing visibility');

  const ownerMembers = await api(
    'GET',
    `/api/v1/organizations/${orgA.id}/members`,
    { user: owner },
  );
  expectOk('OWNER lists organization A members -> 200', ownerMembers);
  check(
    'organization A has five active members',
    ownerMembers.data?.length === 5 &&
      ownerMembers.data.every(
        (member) =>
          member.organizationId === orgA.id &&
          member.isActive === true &&
          member.passwordHash === undefined,
      ),
    ownerMembers.data,
  );
  const ownerMember = ownerMembers.data.find(
    (member) => member.userId === accounts.owner.id,
  );
  ctx.members.owner = ownerMember;

  const agentMembers = await api(
    'GET',
    `/api/v1/organizations/${orgA.id}/members`,
    { user: sessions.agent },
  );
  expectOk('AGENT can list organization A members -> 200', agentMembers);

  const agentInactiveList = await api(
    'GET',
    `/api/v1/organizations/${orgA.id}/members?includeInactive=true`,
    { user: sessions.agent },
  );
  expectError(
    'AGENT cannot list inactive members -> 403',
    agentInactiveList,
    403,
  );

  const customerMembers = await api(
    'GET',
    `/api/v1/organizations/${orgA.id}/members`,
    { user: sessions.customer },
  );
  expectError('CUSTOMER cannot list members -> 403', customerMembers, 403);

  const customer2Members = await api(
    'GET',
    `/api/v1/organizations/${orgA.id}/members`,
    { user: sessions.customer2 },
  );
  expectError(
    'second CUSTOMER cannot list members -> 403',
    customer2Members,
    403,
  );

  const outsiderOrgAMembers = await api(
    'GET',
    `/api/v1/organizations/${orgA.id}/members`,
    { user: sessions.outsider },
  );
  expectError(
    'outsider (org B agent) cannot list org A members -> 403',
    outsiderOrgAMembers,
    403,
  );

  const outsiderOrgBMembers = await api(
    'GET',
    `/api/v1/organizations/${orgB.id}/members`,
    { user: sessions.outsider },
  );
  expectOk(
    'outsider lists their own organization B members -> 200',
    outsiderOrgBMembers,
  );
  check(
    'organization B members include owner and outsider only',
    outsiderOrgBMembers.data?.length === 2 &&
      outsiderOrgBMembers.data.some(
        (member) =>
          member.userId === accounts.owner.id && member.role === 'OWNER',
      ) &&
      outsiderOrgBMembers.data.some(
        (member) =>
          member.userId === accounts.outsider.id && member.role === 'AGENT',
      ),
    outsiderOrgBMembers.data,
  );

  const invalidOrgMembers = await api(
    'GET',
    '/api/v1/organizations/not-an-id/members',
    { user: owner },
  );
  expectError(
    'member list with invalid organization id -> 400',
    invalidOrgMembers,
    400,
  );

  const missingOrgMembers = await api(
    'GET',
    '/api/v1/organizations/000000000000000000000000/members',
    { user: owner },
  );
  expectError(
    'member list for nonexistent organization -> 404',
    missingOrgMembers,
    404,
  );

  section('Organization reads, updates, cache refresh, and RBAC');

  const customerGetA = await api('GET', `/api/v1/organizations/${orgA.id}`, {
    user: sessions.customer,
  });
  expectOk('CUSTOMER can read their organization -> 200', customerGetA);
  check(
    'organization read returns caller role and settings',
    customerGetA.data?.role === 'CUSTOMER' &&
      customerGetA.data?.settings?.timezone === 'America/New_York',
    customerGetA.data,
  );

  const customerGetB = await api('GET', `/api/v1/organizations/${orgB.id}`, {
    user: sessions.customer,
  });
  expectError(
    'CUSTOMER cannot read a different organization -> 403',
    customerGetB,
    403,
  );

  const outsiderGetA = await api('GET', `/api/v1/organizations/${orgA.id}`, {
    user: sessions.outsider,
  });
  expectError('outsider cannot read organization A -> 403', outsiderGetA, 403);

  const customerPatchOrg = await api(
    'PATCH',
    `/api/v1/organizations/${orgA.id}`,
    { user: sessions.customer, body: { description: 'Customer edit attempt' } },
  );
  expectError(
    'CUSTOMER cannot update organization -> 403',
    customerPatchOrg,
    403,
  );

  const agentPatchOrg = await api(
    'PATCH',
    `/api/v1/organizations/${orgA.id}`,
    { user: sessions.agent, body: { description: 'Agent edit attempt' } },
  );
  expectError('AGENT cannot update organization -> 403', agentPatchOrg, 403);

  const adminPatchDesc = await api(
    'PATCH',
    `/api/v1/organizations/${orgA.id}`,
    { user: sessions.admin, body: { description: 'Updated by admin' } },
  );
  expectOk('ADMIN updates organization description -> 200', adminPatchDesc);
  check(
    'organization description updated',
    adminPatchDesc.data?.description === 'Updated by admin',
    adminPatchDesc.data,
  );

  const adminPatchTz = await api(
    'PATCH',
    `/api/v1/organizations/${orgA.id}`,
    {
      user: sessions.admin,
      body: { settings: { timezone: 'Europe/London' } },
    },
  );
  expectOk('ADMIN updates timezone -> 200', adminPatchTz);
  check(
    'settings update merges with existing prefix and default priority',
    adminPatchTz.data?.settings?.timezone === 'Europe/London' &&
      adminPatchTz.data?.settings?.ticketNumberPrefix === 'ACM' &&
      adminPatchTz.data?.settings?.defaultPriority === 'HIGH',
    adminPatchTz.data?.settings,
  );

  const customerGetAfterTz = await api(
    'GET',
    `/api/v1/organizations/${orgA.id}`,
    { user: sessions.customer },
  );
  check(
    'organization cache invalidated after update (customer sees new timezone)',
    customerGetAfterTz.data?.settings?.timezone === 'Europe/London',
    customerGetAfterTz.data?.settings,
  );

  const badTzPatch = await api(
    'PATCH',
    `/api/v1/organizations/${orgA.id}`,
    { user: sessions.admin, body: { settings: { timezone: 'Invalid/Zone' } } },
  );
  expectError('invalid timezone update -> 400', badTzPatch, 400, 'timezone');

  const badPrefixPatch = await api(
    'PATCH',
    `/api/v1/organizations/${orgA.id}`,
    {
      user: sessions.admin,
      body: { settings: { ticketNumberPrefix: 'TOOLONG' } },
    },
  );
  expectError('invalid ticket prefix -> 400', badPrefixPatch, 400);

  const badPriorityPatch = await api(
    'PATCH',
    `/api/v1/organizations/${orgA.id}`,
    { user: sessions.admin, body: { settings: { defaultPriority: 'NOPE' } } },
  );
  expectError('invalid default priority -> 400', badPriorityPatch, 400);

  const adminStatus = await api(
    'PATCH',
    `/api/v1/organizations/${orgA.id}/status`,
    { user: sessions.admin, body: { isActive: false } },
  );
  expectError(
    'ADMIN cannot change organization status -> 403',
    adminStatus,
    403,
    'Insufficient permissions',
  );

  const customerStatus = await api(
    'PATCH',
    `/api/v1/organizations/${orgA.id}/status`,
    { user: sessions.customer, body: { isActive: false } },
  );
  expectError(
    'CUSTOMER cannot change organization status -> 403',
    customerStatus,
    403,
  );

  section('Role management and protection rules');

  const ownerChangeOwn = await api(
    'PATCH',
    `/api/v1/organizations/${orgA.id}/members/${ctx.members.owner.id}/role`,
    { user: owner, body: { role: 'AGENT' } },
  );
  expectError(
    'owner cannot change own role -> 400',
    ownerChangeOwn,
    400,
    'cannot change your own role',
  );

  const ownerRemoveOwn = await api(
    'DELETE',
    `/api/v1/organizations/${orgA.id}/members/${ctx.members.owner.id}`,
    { user: owner },
  );
  expectError(
    'owner cannot remove own membership -> 400',
    ownerRemoveOwn,
    400,
    'cannot remove your own membership',
  );

  const adminChangeOwner = await api(
    'PATCH',
    `/api/v1/organizations/${orgA.id}/members/${ctx.members.owner.id}/role`,
    { user: sessions.admin, body: { role: 'AGENT' } },
  );
  expectError(
    'ADMIN cannot change OWNER role -> 403',
    adminChangeOwner,
    403,
    'Admins cannot manage owners or admins',
  );

  const adminRemoveOwner = await api(
    'DELETE',
    `/api/v1/organizations/${orgA.id}/members/${ctx.members.owner.id}`,
    { user: sessions.admin },
  );
  expectError('ADMIN cannot remove OWNER -> 403', adminRemoveOwner, 403);

  const adminSelfRole = await api(
    'PATCH',
    `/api/v1/organizations/${orgA.id}/members/${ctx.members.admin.id}/role`,
    { user: sessions.admin, body: { role: 'AGENT' } },
  );
  expectError('ADMIN cannot change own role -> 400', adminSelfRole, 400);

  const adminPromoteAgent = await api(
    'PATCH',
    `/api/v1/organizations/${orgA.id}/members/${ctx.members.agent.id}/role`,
    { user: sessions.admin, body: { role: 'ADMIN' } },
  );
  expectError(
    'ADMIN cannot promote AGENT to ADMIN -> 403',
    adminPromoteAgent,
    403,
  );

  const agentChangeRole = await api(
    'PATCH',
    `/api/v1/organizations/${orgA.id}/members/${ctx.members.customer.id}/role`,
    { user: sessions.agent, body: { role: 'AGENT' } },
  );
  expectError('AGENT cannot change member roles -> 403', agentChangeRole, 403);

  const customerChangeRole = await api(
    'PATCH',
    `/api/v1/organizations/${orgA.id}/members/${ctx.members.customer2.id}/role`,
    { user: sessions.customer, body: { role: 'AGENT' } },
  );
  expectError(
    'CUSTOMER cannot change member roles -> 403',
    customerChangeRole,
    403,
  );

  const invalidRoleChange = await api(
    'PATCH',
    `/api/v1/organizations/${orgA.id}/members/${ctx.members.customer.id}/role`,
    { user: sessions.admin, body: { role: 'SUPERUSER' } },
  );
  expectError('role change with invalid role -> 400', invalidRoleChange, 400);

  const promoteCustomer = await api(
    'PATCH',
    `/api/v1/organizations/${orgA.id}/members/${ctx.members.customer.id}/role`,
    { user: sessions.admin, body: { role: 'AGENT' } },
  );
  expectOk('ADMIN changes CUSTOMER to AGENT -> 200', promoteCustomer);
  check(
    'promoted member has AGENT role',
    promoteCustomer.data?.role === 'AGENT' &&
      promoteCustomer.data?.userId === accounts.customer.id,
    promoteCustomer.data,
  );

  const promotedMembers = await api(
    'GET',
    `/api/v1/organizations/${orgA.id}/members`,
    { user: sessions.customer },
  );
  expectOk(
    'promoted customer immediately gains AGENT member-list access -> 200',
    promotedMembers,
  );

  const demoteCustomer = await api(
    'PATCH',
    `/api/v1/organizations/${orgA.id}/members/${ctx.members.customer.id}/role`,
    { user: sessions.admin, body: { role: 'CUSTOMER' } },
  );
  expectOk('ADMIN changes AGENT back to CUSTOMER -> 200', demoteCustomer);
  check(
    'demoted member has CUSTOMER role',
    demoteCustomer.data?.role === 'CUSTOMER',
    demoteCustomer.data,
  );

  const demotedMembers = await api(
    'GET',
    `/api/v1/organizations/${orgA.id}/members`,
    { user: sessions.customer },
  );
  expectError(
    'demoted customer immediately loses member-list access -> 403',
    demotedMembers,
    403,
  );

  const missingMemberRole = await api(
    'PATCH',
    `/api/v1/organizations/${orgA.id}/members/000000000000000000000000/role`,
    { user: sessions.admin, body: { role: 'AGENT' } },
  );
  expectError(
    'role change for nonexistent member -> 404',
    missingMemberRole,
    404,
  );

  const invalidMemberId = await api(
    'PATCH',
    `/api/v1/organizations/${orgA.id}/members/not-an-id/role`,
    { user: sessions.admin, body: { role: 'AGENT' } },
  );
  expectError('role change with invalid member id -> 400', invalidMemberId, 400);

  ctx.members.customer.role = 'CUSTOMER';
  ctx.members.agent.role = 'AGENT';
  ctx.members.admin.role = 'ADMIN';
}
