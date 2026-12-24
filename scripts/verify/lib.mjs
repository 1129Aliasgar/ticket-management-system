// Shared helpers for the live API verification suites.
// The server must already be running against an isolated, cleared database.

export const BASE = process.env.VERIFY_BASE_URL ?? 'http://localhost:5000';
export const ORIGIN = process.env.VERIFY_ORIGIN ?? 'http://localhost:3000';
export const PW = 'CorrectHorseBatteryStaple!2026';
export const NEW_PW = 'BrandNewLongPassword!2026';
export const COOKIE_NAME = 'resolve_sid';

export const state = {
  passed: 0,
  failed: 0,
  failures: [],
};

export function check(name, condition, detail) {
  if (condition) {
    state.passed += 1;
    console.log(`PASS  ${name}`);
  } else {
    state.failed += 1;
    state.failures.push(name);
    const suffix =
      detail === undefined ? '' : ` :: ${JSON.stringify(detail).slice(0, 700)}`;
    console.log(`FAIL  ${name}${suffix}`);
  }
}

export function section(title) {
  console.log(`\n=== ${title} ===`);
}

export async function api(method, path, opts = {}) {
  const {
    user,
    body,
    csrf = true,
    origin = ORIGIN,
    sendCookie = true,
    cookieOverride,
    headers = {},
  } = opts;
  const h = { ...headers };
  const upper = method.toUpperCase();
  const unsafe = !['GET', 'HEAD', 'OPTIONS'].includes(upper);

  if (body !== undefined) {
    h['Content-Type'] = 'application/json';
  }
  if (origin !== null) {
    h['Origin'] = origin;
  }
  if (sendCookie) {
    const cookie =
      cookieOverride !== undefined ? cookieOverride : user?.cookie;
    if (cookie) {
      h['Cookie'] = cookie;
    }
  }
  if (csrf && unsafe) {
    const token = typeof csrf === 'string' ? csrf : user?.csrf;
    if (token) {
      h['X-CSRF-Token'] = token;
    }
  }

  const res = await fetch(`${BASE}${path}`, {
    method: upper,
    headers: h,
    body:
      body === undefined
        ? undefined
        : typeof body === 'string'
          ? body
          : JSON.stringify(body),
  });

  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }

  const setCookies =
    typeof res.headers.getSetCookie === 'function'
      ? res.headers.getSetCookie()
      : res.headers.get('set-cookie')
        ? [res.headers.get('set-cookie')]
        : [];

  const envelopeData =
    json &&
    typeof json === 'object' &&
    Object.prototype.hasOwnProperty.call(json, 'data')
      ? json.data
      : undefined;

  return {
    status: res.status,
    json,
    data: envelopeData,
    text,
    headers: res.headers,
    setCookies,
  };
}

export function extractCookie(res) {
  for (const sc of res.setCookies) {
    const match = /^resolve_sid=([^;]*)/.exec(sc);
    if (match) {
      return match[1] === '' ? null : `${COOKIE_NAME}=${match[1]}`;
    }
  }
  return undefined;
}

export function syncCookie(session, res) {
  const cookie = extractCookie(res);
  if (cookie !== undefined) {
    session.cookie = cookie;
  }
  return cookie;
}

export function isEnvelopeOk(res, expectedStatus = 200) {
  return Boolean(
    res.status === expectedStatus &&
      res.json &&
      res.json.success === true &&
      res.json.statusCode === expectedStatus &&
      typeof res.json.requestId === 'string' &&
      typeof res.json.timestamp === 'string' &&
      Object.prototype.hasOwnProperty.call(res.json, 'data'),
  );
}

export function expectOk(name, res, expectedStatus = 200) {
  const ok = isEnvelopeOk(res, expectedStatus);
  check(name, ok, {
    status: res.status,
    body: res.json ?? res.text.slice(0, 300),
  });
  return ok;
}

export function isErrorEnvelope(res, expectedStatus, messagePart) {
  const body = res.json;
  if (
    !body ||
    res.status !== expectedStatus ||
    body.success !== false ||
    body.statusCode !== expectedStatus ||
    typeof body.error !== 'string' ||
    typeof body.requestId !== 'string' ||
    typeof body.path !== 'string' ||
    typeof body.timestamp !== 'string' ||
    !(typeof body.message === 'string' || Array.isArray(body.message))
  ) {
    return false;
  }

  if (messagePart !== undefined) {
    const text = Array.isArray(body.message)
      ? body.message.join(' | ')
      : body.message;
    if (!text.includes(messagePart)) {
      return false;
    }
  }

  return true;
}

export function expectError(name, res, expectedStatus, messagePart) {
  const ok = isErrorEnvelope(res, expectedStatus, messagePart);
  check(name, ok, {
    expectedStatus,
    messagePart,
    status: res.status,
    body: res.json ?? res.text.slice(0, 300),
  });
  return ok;
}

export async function registerUser(name, email, password = PW) {
  return api('POST', '/api/v1/auth/register', {
    body: { name, email, password },
    csrf: false,
    sendCookie: false,
  });
}

export async function login(email, password = PW) {
  const res = await api('POST', '/api/v1/auth/login', {
    body: { email, password },
    csrf: false,
    sendCookie: false,
  });
  if (res.status !== 200 || !res.data) {
    return { res, session: null };
  }
  const cookie = extractCookie(res);
  const session = {
    email,
    password,
    cookie,
    csrf: res.data.csrfToken,
    userId: res.data.user?.id,
    name: res.data.user?.name,
  };
  return { res, session };
}
