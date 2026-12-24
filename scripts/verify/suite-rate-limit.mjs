import {
  NEW_PW,
  api,
  check,
  expectError,
  section,
} from './lib.mjs';

export async function suiteRateLimit(ctx) {
  const { accounts } = ctx;

  section('Login rate limiting (last suite; blocks login for 60 seconds)');

  let blockedAt = -1;
  let blockedRes = null;
  const attempts = 22;

  for (let index = 1; index <= attempts; index += 1) {
    const res = await api('POST', '/api/v1/auth/login', {
      body: {
        email: accounts.owner.email,
        password: 'definitely-wrong-password-for-rate-limit-test',
      },
      csrf: false,
      sendCookie: false,
    });

    if (res.status === 429) {
      blockedAt = index;
      blockedRes = res;
      break;
    }

    check(
      `login attempt ${index} before limit returns generic 401`,
      res.status === 401 &&
        res.json?.success === false &&
        res.json?.message === 'Invalid email or password',
      { status: res.status, body: res.json },
    );
  }

  check(
    'login limiter blocks the 21st request in the 60s window with 429',
    blockedAt === 21,
    { blockedAt, body: blockedRes?.json },
  );

  if (blockedRes) {
    expectError(
      'rate-limited login returns standard error envelope 429',
      blockedRes,
      429,
    );
    check(
      'rate-limit error message mentions too many requests',
      /too many requests/i.test(
        Array.isArray(blockedRes.json?.message)
          ? blockedRes.json.message.join(' ')
          : (blockedRes.json?.message ?? ''),
      ),
      blockedRes.json,
    );
  }

  const blockedCorrect = await api('POST', '/api/v1/auth/login', {
    body: { email: accounts.owner.email, password: NEW_PW },
    csrf: false,
    sendCookie: false,
  });
  expectError(
    'correct credentials are also blocked while login rate limit is active',
    blockedCorrect,
    429,
  );

  const blockedAgain = await api('POST', '/api/v1/auth/login', {
    body: { email: accounts.admin.email, password: 'wrong-password' },
    csrf: false,
    sendCookie: false,
  });
  expectError(
    'subsequent login request remains blocked during block window -> 429',
    blockedAgain,
    429,
  );

  const healthDuringBlock = await api('GET', '/health/ready', {
    csrf: false,
    origin: null,
  });
  check(
    'health readiness is unaffected while login route is blocked',
    healthDuringBlock.status === 200 &&
      healthDuringBlock.json?.status === 'ok',
    healthDuringBlock.json,
  );
}
