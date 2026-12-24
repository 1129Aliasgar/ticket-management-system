import {
  NEW_PW,
  ORIGIN,
  PW,
  api,
  check,
  expectError,
  expectOk,
  extractCookie,
  login,
  registerUser,
  section,
  state,
  syncCookie,
} from './lib.mjs';

const UUID_V4_LIKE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function suiteAuth(ctx) {
  const accounts = {
    owner: { name: 'Owner One', email: 'owner@verify.test', password: PW },
    admin: { name: 'Admin Two', email: 'admin@verify.test', password: PW },
    agent: { name: 'Agent Three', email: 'agent@verify.test', password: PW },
    customer: {
      name: 'Customer Four',
      email: 'customer@verify.test',
      password: PW,
    },
    customer2: {
      name: 'Customer Five',
      email: 'customer2@verify.test',
      password: PW,
    },
    outsider: {
      name: 'Outsider Six',
      email: 'outsider@verify.test',
      password: PW,
    },
  };
  ctx.accounts = accounts;
  ctx.sessions = {};

  section('Registration');

  for (const [key, account] of Object.entries(accounts)) {
    const res = await registerUser(account.name, account.email, account.password);
    expectOk(`register ${key} -> 201 success envelope`, res, 201);
    const data = res.data;
    check(
      `register ${key} hides password material and returns user DTO`,
      data &&
        UUID_V4_LIKE.test(data.id) === false &&
        /^[0-9a-f]{24}$/i.test(data.id) &&
        data.email === account.email &&
        data.name === account.name &&
        data.isActive === true &&
        data.password === undefined &&
        data.passwordHash === undefined &&
        data.lastLoginAt === null,
      data,
    );
    check(
      `register ${key} does not create a session or set a cookie`,
      res.setCookies.length === 0,
      res.setCookies,
    );
    account.id = data.id;
  }

  const dup = await registerUser('Dup', ' OWNER@verify.test ', PW);
  expectError('duplicate email (case/space normalized) -> 409', dup, 409);

  const badEmail = await registerUser('Bad', 'not-an-email', PW);
  expectError('invalid email -> 400', badEmail, 400);

  const shortPw = await registerUser('Short', 'short@verify.test', 'short');
  expectError('short password -> 400', shortPw, 400);

  const extraReg = await api('POST', '/api/v1/auth/register', {
    body: {
      name: 'Extra',
      email: 'extra@verify.test',
      password: PW,
      role: 'OWNER',
    },
    csrf: false,
    sendCookie: false,
  });
  expectError('unknown register field rejected -> 400', extraReg, 400);

  section('Login, cookie flags, and CSRF boundary');

  const invalidEmail = await login('nobody@verify.test', PW);
  expectError(
    'login unknown email -> generic 401',
    invalidEmail.res,
    401,
    'Invalid email or password',
  );

  const wrongPw = await login(accounts.owner.email, 'wrong-password-123456');
  expectError(
    'login wrong password -> identical generic 401',
    wrongPw.res,
    401,
    'Invalid email or password',
  );

  const badOriginLogin = await api('POST', '/api/v1/auth/login', {
    body: { email: accounts.owner.email, password: PW },
    csrf: false,
    sendCookie: false,
    origin: 'http://evil.example',
  });
  expectError(
    'login with disallowed Origin -> 403',
    badOriginLogin,
    403,
    'Origin not allowed',
  );

  const extraLogin = await api('POST', '/api/v1/auth/login', {
    body: { email: accounts.owner.email, password: PW, rememberMe: true },
    csrf: false,
    sendCookie: false,
  });
  expectError('login with unknown field -> 400', extraLogin, 400);

  const { res: ownerLoginRes, session: ownerInitial } = await login(
    accounts.owner.email,
    PW,
  );
  expectOk('owner login -> 200', ownerLoginRes, 200);
  check(
    'login returns user, null active organization, and 64-hex CSRF token',
    ownerLoginRes.data?.user?.email === accounts.owner.email &&
      ownerLoginRes.data?.activeOrganizationId === null &&
      /^[0-9a-f]{64}$/.test(ownerLoginRes.data?.csrfToken ?? '') &&
      ownerLoginRes.data?.user?.lastLoginAt !== null,
    ownerLoginRes.data,
  );
  const cookieHeader = ownerLoginRes.setCookies[0] ?? '';
  check(
    'session cookie is HttpOnly, SameSite=Lax, Path=/, 7-day Max-Age',
    cookieHeader.startsWith('resolve_sid=') &&
      cookieHeader.includes('; HttpOnly') &&
      cookieHeader.includes('SameSite=Lax') &&
      cookieHeader.includes('Path=/') &&
      cookieHeader.includes('Max-Age=604800') &&
      !cookieHeader.includes('Secure'),
    cookieHeader,
  );
  check(
    'login cookie value is a UUID and matches session cookie jar',
    UUID_V4_LIKE.test(ownerInitial.cookie?.replace('resolve_sid=', '') ?? ''),
    ownerInitial.cookie,
  );

  const me1 = await api('GET', '/api/v1/auth/me', { user: ownerInitial });
  expectOk('GET /auth/me with session cookie -> 200', me1);
  check(
    'me returns same CSRF token and user without password',
    me1.data?.csrfToken === ownerInitial.csrf &&
      me1.data?.user?.id === accounts.owner.id &&
      me1.data?.user?.passwordHash === undefined &&
      me1.data?.activeOrganizationId === null,
    me1.data,
  );
  const noCookie = await api('GET', '/api/v1/auth/me', {
    csrf: false,
    sendCookie: false,
  });
  expectError('protected route without cookie -> 401', noCookie, 401);

  const fakeCookie = await api('GET', '/api/v1/auth/me', {
    csrf: false,
    cookieOverride: 'resolve_sid=00000000-0000-4000-8000-000000000000',
  });
  expectError('protected route with unknown session -> 401', fakeCookie, 401);

  const malformedCookie = await api('GET', '/api/v1/auth/me', {
    csrf: false,
    cookieOverride: 'resolve_sid=not-a-uuid',
  });
  expectError(
    'protected route with malformed session id -> 401',
    malformedCookie,
    401,
  );

  const fakeSessionId = '00000000-0000-4000-8000-000000000000';
  const noCsrf = await api('DELETE', `/api/v1/sessions/${fakeSessionId}`, {
    user: ownerInitial,
    csrf: false,
  });
  expectError('unsafe request without CSRF token -> 403', noCsrf, 403, 'CSRF');

  const wrongCsrf = await api('DELETE', `/api/v1/sessions/${fakeSessionId}`, {
    user: ownerInitial,
    csrf: 'deadbeef',
  });
  expectError(
    'unsafe request with wrong CSRF token -> 403',
    wrongCsrf,
    403,
    'CSRF',
  );

  const badOriginUnsafe = await api(
    'DELETE',
    `/api/v1/sessions/${fakeSessionId}`,
    {
      user: ownerInitial,
      origin: 'http://evil.example',
    },
  );
  expectError(
    'unsafe request with disallowed Origin -> 403',
    badOriginUnsafe,
    403,
    'Origin not allowed',
  );

  const ownMissing = await api('DELETE', `/api/v1/sessions/${fakeSessionId}`, {
    user: ownerInitial,
  });
  expectError(
    'revoking unknown session id -> 404',
    ownMissing,
    404,
    'Session not found',
  );

  section('Login rotates existing session');

  const reloginRes = await api('POST', '/api/v1/auth/login', {
    body: { email: accounts.owner.email, password: PW },
    user: ownerInitial,
    csrf: true,
  });
  expectOk('login carrying existing session cookie + CSRF -> 200', reloginRes);
  const reloginCookie = extractCookie(reloginRes);
  check(
    'login issues a new session id and CSRF token and clears the old cookie',
    reloginCookie &&
      reloginCookie !== ownerInitial.cookie &&
      reloginRes.data?.csrfToken !== ownerInitial.csrf &&
      reloginRes.setCookies[0]?.startsWith('resolve_sid='),
    { reloginCookie, oldCookie: ownerInitial.cookie },
  );
  const oldAfterRelogin = await api('GET', '/api/v1/auth/me', {
    user: ownerInitial,
  });
  expectError(
    'old session is revoked after login regeneration -> 401',
    oldAfterRelogin,
    401,
  );

  const owner = {
    ...ownerInitial,
    cookie: reloginCookie,
    csrf: reloginRes.data.csrfToken,
  };
  ctx.sessions.owner = owner;

  section('Session listing and revocation');

  const { res: secondLoginRes, session: ownerSecond } = await login(
    accounts.owner.email,
    PW,
  );
  expectOk('owner second session login -> 200', secondLoginRes, 200);
  check(
    'second login yields distinct session and CSRF token',
    ownerSecond.cookie !== owner.cookie && ownerSecond.csrf !== owner.csrf,
  );

  const sessionsList = await api('GET', '/api/v1/sessions', { user: owner });
  expectOk('GET /sessions -> 200', sessionsList);
  const list = sessionsList.data ?? [];
  check(
    'GET /sessions lists both active sessions with one marked current',
    Array.isArray(list) &&
      list.length === 2 &&
      list.filter((item) => item.current).length === 1 &&
      list.some((item) => item.id === owner.cookie.replace('resolve_sid=', '')),
    list,
  );
  check(
    'session list entries include timestamps, expiry, and active org',
    list.every(
      (item) =>
        UUID_V4_LIKE.test(item.id) &&
        typeof item.current === 'boolean' &&
        'activeOrganizationId' in item &&
        !Number.isNaN(Date.parse(item.createdAt)) &&
        !Number.isNaN(Date.parse(item.lastUsedAt)) &&
        new Date(item.expiresAt).getTime() > Date.now(),
    ),
    list,
  );

  const otherSession = list.find((item) => !item.current);
  const revokeOther = await api(
    'DELETE',
    `/api/v1/sessions/${otherSession.id}`,
    { user: owner },
  );
  expectOk('DELETE /sessions/:id revokes another owned session', revokeOther);
  check(
    'revoking another session reports currentSessionRevoked=false',
    revokeOther.data?.currentSessionRevoked === false &&
      revokeOther.data?.sessionId === otherSession.id,
    revokeOther.data,
  );
  const ownerSecondMe = await api('GET', '/api/v1/auth/me', {
    user: ownerSecond,
  });
  expectError(
    'revoked second session is rejected -> 401',
    ownerSecondMe,
    401,
  );
  const listAfterRevoke = await api('GET', '/api/v1/sessions', {
    user: owner,
  });
  check(
    'session list now has only the current session',
    listAfterRevoke.data?.length === 1 && listAfterRevoke.data[0].current,
    listAfterRevoke.data,
  );
  const revokeAgain = await api(
    'DELETE',
    `/api/v1/sessions/${otherSession.id}`,
    { user: owner },
  );
  expectError('revoking same session twice -> 404', revokeAgain, 404);

  section('Password change rotates session, CSRF, and revokes other sessions');

  const { res: beforeChangeLoginRes, session: ownerSecondAgain } =
    await login(accounts.owner.email, PW);
  expectOk('owner third login for change-password test -> 200', beforeChangeLoginRes, 200);

  const oldCookieBeforeChange = owner.cookie;
  const oldCsrfBeforeChange = owner.csrf;

  const badCurrentPw = await api('PATCH', '/api/v1/auth/change-password', {
    user: owner,
    body: { currentPassword: 'not-the-current-password', newPassword: NEW_PW },
  });
  expectError(
    'change-password with wrong current password -> 400',
    badCurrentPw,
    400,
    'Current password is incorrect',
  );

  const sameNewPw = await api('PATCH', '/api/v1/auth/change-password', {
    user: owner,
    body: { currentPassword: PW, newPassword: PW },
  });
  expectError(
    'change-password to the same password -> 400',
    sameNewPw,
    400,
    'must be different',
  );

  const changeRes = await api('PATCH', '/api/v1/auth/change-password', {
    user: owner,
    body: { currentPassword: PW, newPassword: NEW_PW },
  });
  expectOk('valid change-password -> 200', changeRes);
  const changedCookie = extractCookie(changeRes);
  check(
    'change-password rotates session cookie and CSRF token',
    changedCookie &&
      changedCookie !== oldCookieBeforeChange &&
      changeRes.data?.csrfToken !== oldCsrfBeforeChange &&
      /^[0-9a-f]{64}$/.test(changeRes.data?.csrfToken ?? '') &&
      changeRes.data?.message === 'Password changed successfully',
    { changedCookie, data: changeRes.data },
  );

  owner.cookie = changedCookie;
  owner.csrf = changeRes.data.csrfToken;
  owner.password = NEW_PW;
  accounts.owner.password = NEW_PW;

  const oldCookieMe = await api('GET', '/api/v1/auth/me', {
    user: owner,
    cookieOverride: oldCookieBeforeChange,
  });
  expectError('pre-change cookie rejected -> 401', oldCookieMe, 401);

  const secondAfterChange = await api('GET', '/api/v1/auth/me', {
    user: ownerSecondAgain,
  });
  expectError(
    'all other sessions revoked by change-password -> 401',
    secondAfterChange,
    401,
  );

  const newMe = await api('GET', '/api/v1/auth/me', { user: owner });
  expectOk('rotated session works on /auth/me', newMe);
  check(
    'rotated session returns rotated CSRF token',
    newMe.data?.csrfToken === owner.csrf,
    newMe.data,
  );

  const oldCsrfWithNewCookie = await api('PATCH', '/api/v1/auth/change-password', {
    user: { ...owner, csrf: oldCsrfBeforeChange },
    body: { currentPassword: NEW_PW, newPassword: 'AnotherBrandNewPassword!2026' },
  });
  expectError(
    'old CSRF token rejected on rotated session -> 403',
    oldCsrfWithNewCookie,
    403,
    'CSRF',
  );

  const oldPwLogin = await login(accounts.owner.email, PW);
  expectError('login with old password after change -> 401', oldPwLogin.res, 401);

  const { res: newPwLoginRes, session: ownerThird } = await login(
    accounts.owner.email,
    NEW_PW,
  );
  expectOk('login with new password -> 200', newPwLoginRes, 200);

  const thirdSessions = await api('GET', '/api/v1/sessions', {
    user: ownerThird,
  });
  check(
    'new password session sees both current sessions, with itself current',
    thirdSessions.data?.length === 2 &&
      thirdSessions.data.filter((item) => item.current).length === 1 &&
      thirdSessions.data.find((item) => item.current).id ===
        ownerThird.cookie.replace('resolve_sid=', ''),
    thirdSessions.data,
  );

  const thirdCookieBeforeRevoke = ownerThird.cookie;
  const currentEntry = thirdSessions.data.find((item) => item.current);
  const revokeCurrent = await api(
    'DELETE',
    `/api/v1/sessions/${currentEntry.id}`,
    { user: ownerThird },
  );
  expectOk('DELETE own current session -> 200', revokeCurrent);
  check(
    'revoking current session reports currentSessionRevoked=true and clears cookie',
    revokeCurrent.data?.currentSessionRevoked === true &&
      extractCookie(revokeCurrent) === null &&
      revokeCurrent.setCookies.some(
        (cookie) => cookie.startsWith('resolve_sid=;') && cookie.includes('Max-Age=0'),
      ),
    { data: revokeCurrent.data, cookies: revokeCurrent.setCookies },
  );
  const thirdAfterRevoke = await api('GET', '/api/v1/auth/me', {
    cookieOverride: thirdCookieBeforeRevoke,
  });
  expectError(
    'session revoked by itself is rejected -> 401',
    thirdAfterRevoke,
    401,
  );

  const remainingSessions = await api('GET', '/api/v1/sessions', {
    user: owner,
  });
  check(
    'only the original rotated session remains',
    remainingSessions.data?.length === 1 &&
      remainingSessions.data[0].current === true,
    remainingSessions.data,
  );

  const { res: fourthLoginRes, session: ownerFourth } = await login(
    accounts.owner.email,
    NEW_PW,
  );
  expectOk('owner fourth login before revoke-all -> 200', fourthLoginRes, 200);

  const revokeAll = await api('DELETE', '/api/v1/sessions', { user: owner });
  expectOk('DELETE /sessions revokes all sessions -> 200', revokeAll);
  check(
    'revoke-all reports revokedCount=2 and clears cookie',
    revokeAll.data?.revokedCount === 2 &&
      extractCookie(revokeAll) === null &&
      revokeAll.setCookies.some((cookie) => cookie.includes('Max-Age=0')),
    { data: revokeAll.data, cookies: revokeAll.setCookies },
  );
  const ownerAfterRevokeAll = await api('GET', '/api/v1/auth/me', {
    user: owner,
  });
  expectError('own session invalid after revoke-all -> 401', ownerAfterRevokeAll, 401);
  const fourthAfterRevokeAll = await api('GET', '/api/v1/auth/me', {
    user: ownerFourth,
  });
  expectError(
    'other session invalid after revoke-all -> 401',
    fourthAfterRevokeAll,
    401,
  );

  const { res: finalOwnerLoginRes, session: finalOwner } = await login(
    accounts.owner.email,
    NEW_PW,
  );
  expectOk('owner final login after revoke-all -> 200', finalOwnerLoginRes, 200);
  ctx.sessions.owner = finalOwner;

  section('Other account logins and logout');

  for (const key of ['admin', 'agent', 'customer', 'customer2', 'outsider']) {
    const { res, session } = await login(
      accounts[key].email,
      accounts[key].password,
    );
    expectOk(`${key} login -> 200`, res, 200);
    check(
      `${key} session has distinct cookie, CSRF token, and null active org`,
      session?.cookie &&
        session.csrf &&
        res.data?.activeOrganizationId === null &&
        session.cookie !== ctx.sessions.owner.cookie &&
        session.csrf !== ctx.sessions.owner.csrf,
      res.data,
    );
    ctx.sessions[key] = session;
  }

  const { res: tempRes, session: tempSession } = await login(
    accounts.customer2.email,
    PW,
  );
  expectOk('temporary customer2 login for logout test -> 200', tempRes, 200);

  const logoutNoCsrf = await api('POST', '/api/v1/auth/logout', {
    user: tempSession,
    csrf: false,
  });
  expectError('logout without CSRF token -> 403', logoutNoCsrf, 403, 'CSRF');

  const logoutBadOrigin = await api('POST', '/api/v1/auth/logout', {
    user: tempSession,
    origin: 'http://evil.example',
  });
  expectError(
    'logout with disallowed Origin -> 403',
    logoutBadOrigin,
    403,
    'Origin not allowed',
  );

  const tempStillAlive = await api('GET', '/api/v1/auth/me', {
    user: tempSession,
  });
  expectOk('failed logout attempts leave the session intact', tempStillAlive);
  const tempCookie = tempSession.cookie;

  const logoutRes = await api('POST', '/api/v1/auth/logout', {
    user: tempSession,
  });
  expectOk('valid logout -> 200', logoutRes);
  check(
    'logout returns message, clears cookie with Max-Age=0',
    typeof logoutRes.data?.message === 'string' &&
      logoutRes.data.message.length > 0 &&
      extractCookie(logoutRes) === null &&
      logoutRes.setCookies.some((cookie) => cookie.includes('Max-Age=0')),
    { data: logoutRes.data, cookies: logoutRes.setCookies },
  );
  const tempAfterLogout = await api('GET', '/api/v1/auth/me', {
    cookieOverride: tempCookie,
  });
  expectError('logged-out session rejected -> 401', tempAfterLogout, 401);

  const mainCustomer2Me = await api('GET', '/api/v1/auth/me', {
    user: ctx.sessions.customer2,
  });
  expectOk(
    'logout only revokes the current session, not sibling sessions',
    mainCustomer2Me,
  );

  console.log(
    `\nAuth suite progress: passed=${state.passed} failed=${state.failed}`,
  );
  return ctx;
}
