import {
  api,
  check,
  expectError,
  expectOk,
  section,
} from './lib.mjs';

const HEX24 = /^[0-9a-f]{24}$/i;
const MISSING_ID = '000000000000000000000000';

export async function suiteCatalog(ctx) {
  const { accounts, sessions, orgs, members } = ctx;
  const owner = sessions.owner;
  const orgA = orgs.a;
  ctx.depts = {};
  ctx.cats = {};

  section('Departments');

  const initialDepts = await api('GET', '/api/v1/departments', {
    user: sessions.customer,
  });
  expectOk('CUSTOMER lists departments on empty organization -> 200', initialDepts);
  check(
    'empty department list returns empty array',
    Array.isArray(initialDepts.data) && initialDepts.data.length === 0,
    initialDepts.data,
  );

  const agentCreateDept = await api('POST', '/api/v1/departments', {
    user: sessions.agent,
    body: { name: 'Agent Department' },
  });
  expectError('AGENT cannot create department -> 403', agentCreateDept, 403);

  const customerCreateDept = await api('POST', '/api/v1/departments', {
    user: sessions.customer,
    body: { name: 'Customer Department' },
  });
  expectError(
    'CUSTOMER cannot create department -> 403',
    customerCreateDept,
    403,
  );

  const techRes = await api('POST', '/api/v1/departments', {
    user: owner,
    body: {
      name: 'Technical Support',
      description: 'Handles technical issues',
    },
  });
  expectOk('OWNER creates Technical Support department -> 201', techRes, 201);
  const tech = techRes.data;
  ctx.depts.tech = tech;
  check(
    'department response has id, org, name, description, active flag, empty agents',
    HEX24.test(tech?.id) &&
      tech.organizationId === orgA.id &&
      tech.name === 'Technical Support' &&
      tech.description === 'Handles technical issues' &&
      tech.isActive === true &&
      Array.isArray(tech.agentIds) &&
      tech.agentIds.length === 0 &&
      !Number.isNaN(Date.parse(tech.createdAt)) &&
      !Number.isNaN(Date.parse(tech.updatedAt)),
    tech,
  );

  const billingRes = await api('POST', '/api/v1/departments', {
    user: sessions.admin,
    body: { name: 'Billing' },
  });
  expectOk('ADMIN creates Billing department -> 201', billingRes, 201);
  const billing = billingRes.data;
  ctx.depts.billing = billing;
  check(
    'billing department defaults description to empty string and is active',
    billing?.name === 'Billing' &&
      billing.description === '' &&
      billing.isActive === true,
    billing,
  );

  const dupDept = await api('POST', '/api/v1/departments', {
    user: owner,
    body: { name: 'technical support' },
  });
  expectError(
    'duplicate department name (case-insensitive) -> 409',
    dupDept,
    409,
  );

  const badDeptName = await api('POST', '/api/v1/departments', {
    user: owner,
    body: { name: 'X' },
  });
  expectError('department name too short -> 400', badDeptName, 400);

  const extraDeptField = await api('POST', '/api/v1/departments', {
    user: owner,
    body: { name: 'Valid Name', unknown: true },
  });
  expectError('unknown department field rejected -> 400', extraDeptField, 400);

  const customerDepts = await api('GET', '/api/v1/departments', {
    user: sessions.customer,
  });
  check(
    'department list cache invalidated after creates (customer sees both)',
    customerDepts.data?.length === 2 &&
      [tech.id, billing.id].every((id) =>
        customerDepts.data.some((dept) => dept.id === id),
      ),
    customerDepts.data,
  );

  const customerGetTech = await api(
    'GET',
    `/api/v1/departments/${tech.id}`,
    { user: sessions.customer },
  );
  expectOk('CUSTOMER reads active department by id -> 200', customerGetTech);
  check(
    'department detail includes empty agentIds',
    customerGetTech.data?.id === tech.id &&
      Array.isArray(customerGetTech.data?.agentIds) &&
      customerGetTech.data.agentIds.length === 0,
    customerGetTech.data,
  );

  const invalidDeptGet = await api('GET', '/api/v1/departments/not-an-id', {
    user: sessions.customer,
  });
  expectError('department get with invalid id -> 400', invalidDeptGet, 400);

  const missingDeptGet = await api('GET', `/api/v1/departments/${MISSING_ID}`, {
    user: sessions.customer,
  });
  expectError('department get for nonexistent id -> 404', missingDeptGet, 404);

  const agentPatchDept = await api(
    'PATCH',
    `/api/v1/departments/${tech.id}`,
    { user: sessions.agent, body: { name: 'Hacked' } },
  );
  expectError('AGENT cannot update department -> 403', agentPatchDept, 403);

  const customerPatchDept = await api(
    'PATCH',
    `/api/v1/departments/${tech.id}`,
    { user: sessions.customer, body: { name: 'Hacked' } },
  );
  expectError(
    'CUSTOMER cannot update department -> 403',
    customerPatchDept,
    403,
  );

  const patchTechDesc = await api(
    'PATCH',
    `/api/v1/departments/${tech.id}`,
    {
      user: owner,
      body: { description: 'Updated technical support description' },
    },
  );
  expectOk('OWNER updates department description -> 200', patchTechDesc);
  check(
    'department description updated while name unchanged',
    patchTechDesc.data?.description ===
      'Updated technical support description' &&
      patchTechDesc.data?.name === 'Technical Support',
    patchTechDesc.data,
  );

  const customerGetTechUpdated = await api(
    'GET',
    `/api/v1/departments/${tech.id}`,
    { user: sessions.customer },
  );
  check(
    'department item cache invalidated after update',
    customerGetTechUpdated.data?.description ===
      'Updated technical support description',
    customerGetTechUpdated.data,
  );

  const renameDeptConflict = await api(
    'PATCH',
    `/api/v1/departments/${billing.id}`,
    { user: owner, body: { name: ' technical support ' } },
  );
  expectError(
    'renaming department to existing name (case-insensitive) -> 409',
    renameDeptConflict,
    409,
  );

  const deactivateTech = await api(
    'PATCH',
    `/api/v1/departments/${tech.id}/status`,
    { user: owner, body: { isActive: false } },
  );
  expectOk('OWNER deactivates Technical Support -> 200', deactivateTech);
  check(
    'department marked inactive',
    deactivateTech.data?.isActive === false,
    deactivateTech.data,
  );

  const customerGetInactiveDept = await api(
    'GET',
    `/api/v1/departments/${tech.id}`,
    { user: sessions.customer },
  );
  expectError(
    'CUSTOMER gets 404 for inactive department by id',
    customerGetInactiveDept,
    404,
  );

  const customerActiveDepts = await api('GET', '/api/v1/departments', {
    user: sessions.customer,
  });
  check(
    'active department list excludes inactive department (cache invalidated)',
    customerActiveDepts.data?.length === 1 &&
      customerActiveDepts.data[0].id === billing.id,
    customerActiveDepts.data,
  );

  const customerInactiveDepts = await api(
    'GET',
    '/api/v1/departments?includeInactive=true',
    { user: sessions.customer },
  );
  expectError(
    'CUSTOMER cannot request includeInactive -> 403',
    customerInactiveDepts,
    403,
  );

  const agentInactiveDepts = await api(
    'GET',
    '/api/v1/departments?includeInactive=true',
    { user: sessions.agent },
  );
  check(
    'AGENT includeInactive=true sees both active and inactive departments',
    agentInactiveDepts.data?.length === 2 &&
      agentInactiveDepts.data.find((dept) => dept.id === tech.id)?.isActive ===
        false,
    agentInactiveDepts.data,
  );

  const assignToInactive = await api(
    'PATCH',
    `/api/v1/departments/${tech.id}/agents`,
    { user: owner, body: { agentIds: [accounts.agent.id] } },
  );
  expectError(
    'cannot assign agents to inactive department -> 400',
    assignToInactive,
    400,
    'inactive',
  );

  const invalidStatusBody = await api(
    'PATCH',
    `/api/v1/departments/${tech.id}/status`,
    { user: owner, body: { isActive: 'nope' } },
  );
  expectError('department status with non-boolean -> 400', invalidStatusBody, 400);

  const reactivateTech = await api(
    'PATCH',
    `/api/v1/departments/${tech.id}/status`,
    { user: owner, body: { isActive: true } },
  );
  expectOk('OWNER reactivates Technical Support -> 200', reactivateTech);
  check('department active again', reactivateTech.data?.isActive === true);

  const customerDeptsAgain = await api('GET', '/api/v1/departments', {
    user: sessions.customer,
  });
  check(
    'reactivated department returns to active list',
    customerDeptsAgain.data?.length === 2,
    customerDeptsAgain.data,
  );

  section('Department agent assignment');

  const assignTech = await api(
    'PATCH',
    `/api/v1/departments/${tech.id}/agents`,
    { user: owner, body: { agentIds: [accounts.agent.id] } },
  );
  expectOk('OWNER assigns agent to Technical Support -> 200', assignTech);
  check(
    'department response lists assigned agent user id',
    Array.isArray(assignTech.data?.agentIds) &&
      assignTech.data.agentIds.length === 1 &&
      assignTech.data.agentIds[0] === accounts.agent.id,
    assignTech.data,
  );

  const assignBilling = await api(
    'PATCH',
    `/api/v1/departments/${billing.id}/agents`,
    { user: sessions.admin, body: { agentIds: [accounts.admin.id] } },
  );
  expectOk('ADMIN assigns admin user to Billing -> 200', assignBilling);
  check(
    'billing department lists admin as agent',
    assignBilling.data?.agentIds?.length === 1 &&
      assignBilling.data.agentIds[0] === accounts.admin.id,
    assignBilling.data,
  );

  const membersAfterAssign = await api(
    'GET',
    `/api/v1/organizations/${orgA.id}/members`,
    { user: owner },
  );
  const agentMember = membersAfterAssign.data?.find(
    (member) => member.userId === accounts.agent.id,
  );
  const adminMember = membersAfterAssign.data?.find(
    (member) => member.userId === accounts.admin.id,
  );
  const customerMember = membersAfterAssign.data?.find(
    (member) => member.userId === accounts.customer.id,
  );
  check(
    'membership.departmentIds reflects department assignments',
    agentMember?.departmentIds?.includes(tech.id) &&
      adminMember?.departmentIds?.includes(billing.id) &&
      customerMember?.departmentIds?.length === 0,
    {
      agent: agentMember?.departmentIds,
      admin: adminMember?.departmentIds,
      customer: customerMember?.departmentIds,
    },
  );

  const customerGetAssigned = await api(
    'GET',
    `/api/v1/departments/${tech.id}`,
    { user: sessions.customer },
  );
  check(
    'department item cache invalidated after agent assignment',
    customerGetAssigned.data?.agentIds?.length === 1 &&
      customerGetAssigned.data.agentIds[0] === accounts.agent.id,
    customerGetAssigned.data,
  );

  const assignCustomer = await api(
    'PATCH',
    `/api/v1/departments/${tech.id}/agents`,
    { user: owner, body: { agentIds: [accounts.customer.id] } },
  );
  expectError(
    'assigning a CUSTOMER as department agent -> 400',
    assignCustomer,
    400,
  );

  const assignMissing = await api(
    'PATCH',
    `/api/v1/departments/${tech.id}/agents`,
    { user: owner, body: { agentIds: [MISSING_ID] } },
  );
  expectError(
    'assigning nonexistent user as department agent -> 400',
    assignMissing,
    400,
  );

  const assignBadId = await api(
    'PATCH',
    `/api/v1/departments/${tech.id}/agents`,
    { user: owner, body: { agentIds: ['not-an-id'] } },
  );
  expectError('assigning malformed agent id -> 400', assignBadId, 400);

  const assignDuplicates = await api(
    'PATCH',
    `/api/v1/departments/${tech.id}/agents`,
    {
      user: owner,
      body: { agentIds: [accounts.agent.id, accounts.agent.id] },
    },
  );
  expectError('duplicate agent ids rejected -> 400', assignDuplicates, 400);

  const agentAssignAgents = await api(
    'PATCH',
    `/api/v1/departments/${tech.id}/agents`,
    { user: sessions.agent, body: { agentIds: [] } },
  );
  expectError(
    'AGENT cannot change department agent assignments -> 403',
    agentAssignAgents,
    403,
  );

  const clearBilling = await api(
    'PATCH',
    `/api/v1/departments/${billing.id}/agents`,
    { user: sessions.admin, body: { agentIds: [] } },
  );
  expectOk('ADMIN clears Billing agent list with empty array -> 200', clearBilling);
  check(
    'billing agentIds empty after clear',
    clearBilling.data?.agentIds?.length === 0,
    clearBilling.data,
  );

  const restoreBilling = await api(
    'PATCH',
    `/api/v1/departments/${billing.id}/agents`,
    { user: sessions.admin, body: { agentIds: [accounts.admin.id] } },
  );
  expectOk('ADMIN restores admin in Billing -> 200', restoreBilling);
  check(
    'billing agentIds restored',
    restoreBilling.data?.agentIds?.length === 1 &&
      restoreBilling.data.agentIds[0] === accounts.admin.id,
    restoreBilling.data,
  );

  section('Categories');

  const initialCats = await api('GET', '/api/v1/categories', {
    user: sessions.customer,
  });
  expectOk('CUSTOMER lists categories on empty organization -> 200', initialCats);
  check(
    'empty category list returns empty array',
    Array.isArray(initialCats.data) && initialCats.data.length === 0,
    initialCats.data,
  );

  const agentCreateCat = await api('POST', '/api/v1/categories', {
    user: sessions.agent,
    body: { name: 'Agent Category' },
  });
  expectError('AGENT cannot create category -> 403', agentCreateCat, 403);

  const customerCreateCat = await api('POST', '/api/v1/categories', {
    user: sessions.customer,
    body: { name: 'Customer Category' },
  });
  expectError(
    'CUSTOMER cannot create category -> 403',
    customerCreateCat,
    403,
  );

  const bugRes = await api('POST', '/api/v1/categories', {
    user: owner,
    body: { name: 'Bug', description: 'Software defects' },
  });
  expectOk('OWNER creates Bug category -> 201', bugRes, 201);
  const bug = bugRes.data;
  ctx.cats.bug = bug;
  check(
    'category response has id, org, name, description, active flag',
    HEX24.test(bug?.id) &&
      bug.organizationId === orgA.id &&
      bug.name === 'Bug' &&
      bug.description === 'Software defects' &&
      bug.isActive === true &&
      !Number.isNaN(Date.parse(bug.createdAt)),
    bug,
  );

  const catBillingRes = await api('POST', '/api/v1/categories', {
    user: sessions.admin,
    body: { name: 'Billing' },
  });
  expectOk('ADMIN creates Billing category -> 201', catBillingRes, 201);
  const catBilling = catBillingRes.data;
  ctx.cats.billing = catBilling;
  check(
    'billing category has empty description default and active flag',
    catBilling?.name === 'Billing' &&
      catBilling.description === '' &&
      catBilling.isActive === true,
    catBilling,
  );

  const dupCat = await api('POST', '/api/v1/categories', {
    user: owner,
    body: { name: 'BUG' },
  });
  expectError('duplicate category name (case-insensitive) -> 409', dupCat, 409);

  const badCatName = await api('POST', '/api/v1/categories', {
    user: owner,
    body: { name: 'X' },
  });
  expectError('category name too short -> 400', badCatName, 400);

  const customerCats = await api('GET', '/api/v1/categories', {
    user: sessions.customer,
  });
  check(
    'category list cache invalidated after creates (customer sees both)',
    customerCats.data?.length === 2 &&
      [bug.id, catBilling.id].every((id) =>
        customerCats.data.some((cat) => cat.id === id),
      ),
    customerCats.data,
  );

  const customerGetBug = await api(
    'GET',
    `/api/v1/categories/${bug.id}`,
    { user: sessions.customer },
  );
  expectOk('CUSTOMER reads active category by id -> 200', customerGetBug);

  const invalidCatGet = await api('GET', '/api/v1/categories/not-an-id', {
    user: sessions.customer,
  });
  expectError('category get with invalid id -> 400', invalidCatGet, 400);

  const missingCatGet = await api('GET', `/api/v1/categories/${MISSING_ID}`, {
    user: sessions.customer,
  });
  expectError('category get for nonexistent id -> 404', missingCatGet, 404);

  const agentPatchCat = await api(
    'PATCH',
    `/api/v1/categories/${bug.id}`,
    { user: sessions.agent, body: { name: 'Hacked' } },
  );
  expectError('AGENT cannot update category -> 403', agentPatchCat, 403);

  const patchBugDesc = await api(
    'PATCH',
    `/api/v1/categories/${bug.id}`,
    { user: owner, body: { description: 'Confirmed software defects' } },
  );
  expectOk('OWNER updates category description -> 200', patchBugDesc);
  check(
    'category description updated',
    patchBugDesc.data?.description === 'Confirmed software defects' &&
      patchBugDesc.data?.name === 'Bug',
    patchBugDesc.data,
  );

  const customerGetBugUpdated = await api(
    'GET',
    `/api/v1/categories/${bug.id}`,
    { user: sessions.customer },
  );
  check(
    'category item cache invalidated after update',
    customerGetBugUpdated.data?.description === 'Confirmed software defects',
    customerGetBugUpdated.data,
  );

  const renameCatConflict = await api(
    'PATCH',
    `/api/v1/categories/${catBilling.id}`,
    { user: owner, body: { name: ' bug ' } },
  );
  expectError(
    'renaming category to existing name (case-insensitive) -> 409',
    renameCatConflict,
    409,
  );

  const deactivateCatBilling = await api(
    'PATCH',
    `/api/v1/categories/${catBilling.id}/status`,
    { user: owner, body: { isActive: false } },
  );
  expectOk('OWNER deactivates Billing category -> 200', deactivateCatBilling);
  check(
    'category marked inactive',
    deactivateCatBilling.data?.isActive === false,
    deactivateCatBilling.data,
  );

  const customerGetInactiveCat = await api(
    'GET',
    `/api/v1/categories/${catBilling.id}`,
    { user: sessions.customer },
  );
  expectError(
    'CUSTOMER gets 404 for inactive category by id',
    customerGetInactiveCat,
    404,
  );

  const customerActiveCats = await api('GET', '/api/v1/categories', {
    user: sessions.customer,
  });
  check(
    'active category list excludes inactive category (cache invalidated)',
    customerActiveCats.data?.length === 1 &&
      customerActiveCats.data[0].id === bug.id,
    customerActiveCats.data,
  );

  const customerInactiveCats = await api(
    'GET',
    '/api/v1/categories?includeInactive=true',
    { user: sessions.customer },
  );
  expectError(
    'CUSTOMER cannot request inactive categories -> 403',
    customerInactiveCats,
    403,
  );

  const agentInactiveCats = await api(
    'GET',
    '/api/v1/categories?includeInactive=true',
    { user: sessions.agent },
  );
  check(
    'AGENT includeInactive=true sees both categories',
    agentInactiveCats.data?.length === 2 &&
      agentInactiveCats.data.find((cat) => cat.id === catBilling.id)
        ?.isActive === false,
    agentInactiveCats.data,
  );

  const invalidCatStatus = await api(
    'PATCH',
    `/api/v1/categories/${catBilling.id}/status`,
    { user: owner, body: { isActive: 'nope' } },
  );
  expectError('category status with non-boolean -> 400', invalidCatStatus, 400);

  const reactivateCatBilling = await api(
    'PATCH',
    `/api/v1/categories/${catBilling.id}/status`,
    { user: owner, body: { isActive: true } },
  );
  expectOk('OWNER reactivates Billing category -> 200', reactivateCatBilling);

  const customerCatsAgain = await api('GET', '/api/v1/categories', {
    user: sessions.customer,
  });
  check(
    'reactivated category returns to active list',
    customerCatsAgain.data?.length === 2,
    customerCatsAgain.data,
  );

  // Refresh member ids captured before department assignment checks.
  ctx.members.agent = { ...members.agent, departmentIds: [tech.id] };
}
