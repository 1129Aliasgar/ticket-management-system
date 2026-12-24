import {
  api,
  check,
  expectError,
  expectOk,
  section,
} from './lib.mjs';

const HEX24 = /^[0-9a-f]{24}$/i;
const MISSING_ID = '000000000000000000000000';

export async function suiteComments(ctx) {
  const { accounts, sessions, orgs } = ctx;
  const orgA = orgs.a;
  const admin = sessions.admin;
  const agent = sessions.agent;
  const customer = sessions.customer;
  const customer2 = sessions.customer2;
  const outsider = sessions.outsider;
  const t1 = ctx.tickets.t1;
  const t2 = ctx.tickets.t2;
  const comments = {};
  ctx.comments = comments;

  section('Comment creation and internal notes');

  const pubAgentRes = await api('POST', `/api/v1/tickets/${t1.id}/comments`, {
    user: agent,
    body: { body: 'Public reply from agent.' },
  });
  expectOk('AGENT adds public comment to ticket 1 -> 201', pubAgentRes, 201);
  comments.pubAgent = pubAgentRes.data;
  check(
    'comment response has id, org, ticket, author, body, flags, timestamps',
    HEX24.test(comments.pubAgent?.id) &&
      comments.pubAgent.organizationId === orgA.id &&
      comments.pubAgent.ticketId === t1.id &&
      comments.pubAgent.authorId === accounts.agent.id &&
      comments.pubAgent.body === 'Public reply from agent.' &&
      comments.pubAgent.isInternal === false &&
      comments.pubAgent.isEdited === false &&
      comments.pubAgent.editedAt === null &&
      !Number.isNaN(Date.parse(comments.pubAgent.createdAt)),
    comments.pubAgent,
  );

  const intAgentRes = await api('POST', `/api/v1/tickets/${t1.id}/comments`, {
    user: agent,
    body: { body: 'Internal note: do not share.', isInternal: true },
  });
  expectOk('AGENT adds internal note -> 201', intAgentRes, 201);
  comments.intAgent = intAgentRes.data;
  check(
    'agent internal note flagged isInternal=true',
    comments.intAgent?.isInternal === true &&
      comments.intAgent.authorId === accounts.agent.id,
    comments.intAgent,
  );

  const intAdminRes = await api('POST', `/api/v1/tickets/${t1.id}/comments`, {
    user: admin,
    body: { body: 'Admin internal note.', isInternal: true },
  });
  expectOk('ADMIN adds internal note -> 201', intAdminRes, 201);
  comments.intAdmin = intAdminRes.data;
  check(
    'admin internal note authored by admin',
    comments.intAdmin?.isInternal === true &&
      comments.intAdmin.authorId === accounts.admin.id,
    comments.intAdmin,
  );

  const pubCustomerRes = await api('POST', `/api/v1/tickets/${t1.id}/comments`, {
    user: customer,
    body: { body: 'Customer follow-up.' },
  });
  expectOk('CUSTOMER adds public comment to own ticket -> 201', pubCustomerRes, 201);
  comments.pubCustomer = pubCustomerRes.data;
  check(
    'customer comment is public and authored by customer',
    comments.pubCustomer?.isInternal === false &&
      comments.pubCustomer.authorId === accounts.customer.id,
    comments.pubCustomer,
  );

  const customerInternal = await api(
    'POST',
    `/api/v1/tickets/${t1.id}/comments`,
    { user: customer, body: { body: 'Secret', isInternal: true } },
  );
  expectError(
    'CUSTOMER cannot create internal note -> 403',
    customerInternal,
    403,
    'internal notes',
  );

  const blankComment = await api('POST', `/api/v1/tickets/${t1.id}/comments`, {
    user: customer,
    body: { body: '   ' },
  });
  expectError('blank comment body rejected -> 400', blankComment, 400);

  const tooLongComment = await api(
    'POST',
    `/api/v1/tickets/${t1.id}/comments`,
    { user: customer, body: { body: 'x'.repeat(5001) } },
  );
  expectError('comment body over 5000 chars -> 400', tooLongComment, 400);

  const extraCommentField = await api(
    'POST',
    `/api/v1/tickets/${t1.id}/comments`,
    { user: customer, body: { body: 'Valid body', unknown: true } },
  );
  expectError('unknown comment field rejected -> 400', extraCommentField, 400);

  const customerCommentOtherTicket = await api(
    'POST',
    `/api/v1/tickets/${t2.id}/comments`,
    { user: customer, body: { body: 'Not my ticket' } },
  );
  expectError(
    'CUSTOMER cannot comment on another customer ticket -> 404',
    customerCommentOtherTicket,
    404,
  );

  const customer2CommentOtherTicket = await api(
    'POST',
    `/api/v1/tickets/${t1.id}/comments`,
    { user: customer2, body: { body: 'Not my ticket' } },
  );
  expectError(
    'second CUSTOMER cannot comment on ticket 1 -> 404',
    customer2CommentOtherTicket,
    404,
  );

  const outsiderComment = await api(
    'POST',
    `/api/v1/tickets/${t1.id}/comments`,
    { user: outsider, body: { body: 'Cross-tenant comment' } },
  );
  expectError(
    'outsider cannot comment on another tenant ticket -> 404',
    outsiderComment,
    404,
  );

  const pubCustomer2Res = await api(
    'POST',
    `/api/v1/tickets/${t2.id}/comments`,
    { user: customer2, body: { body: 'Customer2 follow-up on ticket 2.' } },
  );
  expectOk('second CUSTOMER comments on own ticket 2 -> 201', pubCustomer2Res, 201);
  comments.pubCustomer2 = pubCustomer2Res.data;

  section('Comment listing, internal note hiding, and pagination');

  const customerList = await api(
    'GET',
    `/api/v1/tickets/${t1.id}/comments`,
    { user: customer },
  );
  expectOk('CUSTOMER lists comments on own ticket -> 200', customerList);
  check(
    'CUSTOMER list contains only public comments (2) and hides internal notes',
    customerList.data?.total === 2 &&
      customerList.data.items.length === 2 &&
      customerList.data.items.every((item) => item.isInternal === false) &&
      !customerList.data.items.some(
        (item) =>
          item.id === comments.intAgent.id || item.id === comments.intAdmin.id,
      ) &&
      customerList.data.items.some((item) => item.id === comments.pubAgent.id) &&
      customerList.data.items.some(
        (item) => item.id === comments.pubCustomer.id,
      ),
    customerList.data,
  );

  const customerPaged = await api(
    'GET',
    `/api/v1/tickets/${t1.id}/comments?page=1&limit=1`,
    { user: customer },
  );
  check(
    'comment pagination counts only visible comments',
    customerPaged.data?.items?.length === 1 &&
      customerPaged.data?.total === 2 &&
      customerPaged.data?.totalPages === 2 &&
      customerPaged.data?.hasNextPage === true &&
      customerPaged.data?.hasPreviousPage === false,
    customerPaged.data,
  );

  const agentList = await api(
    'GET',
    `/api/v1/tickets/${t1.id}/comments`,
    { user: agent },
  );
  expectOk('AGENT lists comments including internal notes -> 200', agentList);
  check(
    'AGENT list has 4 comments in chronological order including both internal notes',
    agentList.data?.total === 4 &&
      agentList.data.items.length === 4 &&
      agentList.data.items
        .map((item) => item.id)
        .join(',') ===
        [
          comments.pubAgent.id,
          comments.intAgent.id,
          comments.intAdmin.id,
          comments.pubCustomer.id,
        ].join(','),
    agentList.data,
  );

  const agentPaged = await api(
    'GET',
    `/api/v1/tickets/${t1.id}/comments?page=2&limit=2`,
    { user: agent },
  );
  check(
    'AGENT comment pagination page 2 contains third and fourth comments',
    agentPaged.data?.total === 4 &&
      agentPaged.data?.items?.length === 2 &&
      agentPaged.data?.hasPreviousPage === true &&
      agentPaged.data?.hasNextPage === false &&
      agentPaged.data.items[0].id === comments.intAdmin.id &&
      agentPaged.data.items[1].id === comments.pubCustomer.id,
    agentPaged.data,
  );

  const customer2ListT2 = await api(
    'GET',
    `/api/v1/tickets/${t2.id}/comments`,
    { user: customer2 },
  );
  check(
    'second CUSTOMER sees own ticket 2 public comment',
    customer2ListT2.data?.total === 1 &&
      customer2ListT2.data.items[0].id === comments.pubCustomer2.id,
    customer2ListT2.data,
  );

  const customer2ListT1 = await api(
    'GET',
    `/api/v1/tickets/${t1.id}/comments`,
    { user: customer2 },
  );
  expectError('second CUSTOMER cannot list comments on ticket 1 -> 404', customer2ListT1, 404);

  const outsiderList = await api(
    'GET',
    `/api/v1/tickets/${t1.id}/comments`,
    { user: outsider },
  );
  expectError('outsider cannot list comments for another tenant -> 404', outsiderList, 404);

  const missingTicketComments = await api(
    'GET',
    `/api/v1/tickets/${MISSING_ID}/comments`,
    { user: agent },
  );
  expectError('comment list for nonexistent ticket -> 404', missingTicketComments, 404);

  const malformedTicketComments = await api(
    'GET',
    '/api/v1/tickets/not-an-id/comments',
    { user: agent },
  );
  expectError('comment list with malformed ticket id -> 400', malformedTicketComments, 400);

  section('Comment editing, IDOR, soft delete, and moderation');

  const customerEditInternal = await api(
    'PATCH',
    `/api/v1/comments/${comments.intAgent.id}`,
    { user: customer, body: { body: 'Trying to read internal note' } },
  );
  expectError(
    'CUSTOMER gets 404 when updating internal note by id -> 404',
    customerEditInternal,
    404,
  );

  const customerDeleteInternal = await api(
    'DELETE',
    `/api/v1/comments/${comments.intAgent.id}`,
    { user: customer },
  );
  expectError(
    'CUSTOMER gets 404 when deleting internal note by id -> 404',
    customerDeleteInternal,
    404,
  );

  const customerEditAgent = await api(
    'PATCH',
    `/api/v1/comments/${comments.pubAgent.id}`,
    { user: customer, body: { body: 'Edited someone else comment' } },
  );
  expectError(
    'CUSTOMER cannot edit another author comment -> 403',
    customerEditAgent,
    403,
  );

  const customerEditOwn = await api(
    'PATCH',
    `/api/v1/comments/${comments.pubCustomer.id}`,
    { user: customer, body: { body: 'Updated customer follow-up.' } },
  );
  expectOk('CUSTOMER edits own comment -> 200', customerEditOwn);
  check(
    'edited comment updates body, sets isEdited/editedAt, keeps author',
    customerEditOwn.data?.body === 'Updated customer follow-up.' &&
      customerEditOwn.data?.isEdited === true &&
      customerEditOwn.data?.editedAt !== null &&
      customerEditOwn.data?.authorId === accounts.customer.id,
    customerEditOwn.data,
  );
  comments.pubCustomer = customerEditOwn.data;

  const agentEditOwn = await api(
    'PATCH',
    `/api/v1/comments/${comments.pubAgent.id}`,
    { user: agent, body: { body: 'Updated public reply.' } },
  );
  expectOk('AGENT edits own comment -> 200', agentEditOwn);
  check(
    'agent comment edit recorded',
    agentEditOwn.data?.body === 'Updated public reply.' &&
      agentEditOwn.data?.isEdited === true,
    agentEditOwn.data,
  );

  const adminEditAgent = await api(
    'PATCH',
    `/api/v1/comments/${comments.pubAgent.id}`,
    { user: admin, body: { body: 'Admin editing agent comment' } },
  );
  expectError(
    'ADMIN cannot edit another author comment -> 403',
    adminEditAgent,
    403,
  );

  const agentEditCustomer = await api(
    'PATCH',
    `/api/v1/comments/${comments.pubCustomer.id}`,
    { user: agent, body: { body: 'Agent editing customer comment' } },
  );
  expectError(
    'AGENT cannot edit customer comment -> 403',
    agentEditCustomer,
    403,
  );

  const agentEditOtherInternal = await api(
    'PATCH',
    `/api/v1/comments/${comments.intAdmin.id}`,
    { user: agent, body: { body: 'Agent editing admin note' } },
  );
  expectError(
    'AGENT cannot edit another author internal note -> 403',
    agentEditOtherInternal,
    403,
  );

  const agentDeleteCustomer = await api(
    'DELETE',
    `/api/v1/comments/${comments.pubCustomer.id}`,
    { user: agent },
  );
  expectError(
    'AGENT cannot delete another author comment (not moderator) -> 403',
    agentDeleteCustomer,
    403,
  );

  const customerDeleteOwn = await api(
    'DELETE',
    `/api/v1/comments/${comments.pubCustomer.id}`,
    { user: customer },
  );
  expectOk('CUSTOMER soft deletes own comment -> 200', customerDeleteOwn);
  check(
    'delete comment response includes message and id',
    typeof customerDeleteOwn.data?.message === 'string' &&
      customerDeleteOwn.data?.id === comments.pubCustomer.id,
    customerDeleteOwn.data,
  );

  const deleteOwnAgain = await api(
    'DELETE',
    `/api/v1/comments/${comments.pubCustomer.id}`,
    { user: customer },
  );
  expectError('deleting already deleted comment -> 404', deleteOwnAgain, 404);

  const editDeletedOwn = await api(
    'PATCH',
    `/api/v1/comments/${comments.pubCustomer.id}`,
    { user: customer, body: { body: 'Editing deleted comment' } },
  );
  expectError('editing deleted comment -> 404', editDeletedOwn, 404);

  const customerListAfterSelfDelete = await api(
    'GET',
    `/api/v1/tickets/${t1.id}/comments`,
    { user: customer },
  );
  check(
    'CUSTOMER list excludes soft-deleted comment (1 public left)',
    customerListAfterSelfDelete.data?.total === 1 &&
      customerListAfterSelfDelete.data.items[0].id === comments.pubAgent.id,
    customerListAfterSelfDelete.data,
  );

  const adminDeleteAgent = await api(
    'DELETE',
    `/api/v1/comments/${comments.pubAgent.id}`,
    { user: admin },
  );
  expectOk('ADMIN moderates and deletes agent comment -> 200', adminDeleteAgent);

  const adminDeleteOwn = await api(
    'DELETE',
    `/api/v1/comments/${comments.intAdmin.id}`,
    { user: admin },
  );
  expectOk('ADMIN deletes own internal note -> 200', adminDeleteOwn);

  const agentListAfterModeration = await api(
    'GET',
    `/api/v1/tickets/${t1.id}/comments`,
    { user: agent },
  );
  check(
    'only surviving internal note remains visible to agent on ticket 1',
    agentListAfterModeration.data?.total === 1 &&
      agentListAfterModeration.data.items[0].id === comments.intAgent.id,
    agentListAfterModeration.data,
  );

  const customerListAfterModeration = await api(
    'GET',
    `/api/v1/tickets/${t1.id}/comments`,
    { user: customer },
  );
  check(
    'customer sees zero comments on ticket 1 after public comments removed',
    customerListAfterModeration.data?.total === 0 &&
      customerListAfterModeration.data?.items?.length === 0,
    customerListAfterModeration.data,
  );

  const t2InternalRes = await api(
    'POST',
    `/api/v1/tickets/${t2.id}/comments`,
    { user: agent, body: { body: 'Ticket 2 internal note.', isInternal: true } },
  );
  expectOk('AGENT adds internal note to ticket 2 -> 201', t2InternalRes, 201);
  comments.t2Internal = t2InternalRes.data;

  const customer2ListBeforeModeration = await api(
    'GET',
    `/api/v1/tickets/${t2.id}/comments`,
    { user: customer2 },
  );
  check(
    'second CUSTOMER still cannot see ticket 2 internal note',
    customer2ListBeforeModeration.data?.total === 1 &&
      customer2ListBeforeModeration.data.items[0].id === comments.pubCustomer2.id,
    customer2ListBeforeModeration.data,
  );

  const adminDeleteCustomer2 = await api(
    'DELETE',
    `/api/v1/comments/${comments.pubCustomer2.id}`,
    { user: admin },
  );
  expectOk(
    'ADMIN moderates and deletes second customer public comment -> 200',
    adminDeleteCustomer2,
  );

  const customer2ListFinal = await api(
    'GET',
    `/api/v1/tickets/${t2.id}/comments`,
    { user: customer2 },
  );
  check(
    'second CUSTOMER sees no comments on ticket 2 (public deleted, internal hidden)',
    customer2ListFinal.data?.total === 0 &&
      customer2ListFinal.data?.items?.length === 0,
    customer2ListFinal.data,
  );

  const agentListT2 = await api(
    'GET',
    `/api/v1/tickets/${t2.id}/comments`,
    { user: agent },
  );
  check(
    'AGENT sees ticket 2 internal note only',
    agentListT2.data?.total === 1 &&
      agentListT2.data.items[0].id === comments.t2Internal.id,
    agentListT2.data,
  );

  const invalidCommentPatch = await api('PATCH', '/api/v1/comments/not-an-id', {
    user: agent,
    body: { body: 'x' },
  });
  expectError('comment edit with malformed id -> 400', invalidCommentPatch, 400);

  const invalidCommentDelete = await api(
    'DELETE',
    '/api/v1/comments/not-an-id',
    { user: agent },
  );
  expectError('comment delete with malformed id -> 400', invalidCommentDelete, 400);

  const missingCommentPatch = await api(
    'PATCH',
    `/api/v1/comments/${MISSING_ID}`,
    { user: agent, body: { body: 'x' } },
  );
  expectError('comment edit for nonexistent id -> 404', missingCommentPatch, 404);

  const missingCommentDelete = await api(
    'DELETE',
    `/api/v1/comments/${MISSING_ID}`,
    { user: agent },
  );
  expectError('comment delete for nonexistent id -> 404', missingCommentDelete, 404);
}
