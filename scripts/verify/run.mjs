import { Redis } from 'ioredis';
import { state, section } from './lib.mjs';
import { suiteBasics } from './suite-basics.mjs';
import { suiteAuth } from './suite-auth.mjs';
import { suiteOrgs } from './suite-orgs.mjs';
import { suiteCatalog } from './suite-catalog.mjs';
import { suiteTickets } from './suite-tickets.mjs';
import { suiteTicketsLife } from './suite-tickets-life.mjs';
import { suiteComments } from './suite-comments.mjs';
import { suiteAnalytics } from './suite-analytics.mjs';
import { suiteAudit } from './suite-audit.mjs';
import { suiteTenant } from './suite-tenant.mjs';
import { suiteRateLimit } from './suite-rate-limit.mjs';

const REDIS_HOST = process.env.REDIS_HOST ?? 'localhost';
const REDIS_PORT = Number(process.env.REDIS_PORT ?? 6379);

const suites = [
  ['basics', suiteBasics],
  ['auth', suiteAuth],
  ['organizations', suiteOrgs],
  ['catalog', suiteCatalog],
  ['tickets', suiteTickets],
  ['ticket lifecycle', suiteTicketsLife],
  ['comments', suiteComments],
  ['analytics', suiteAnalytics],
  ['audit', suiteAudit],
  ['tenant isolation', suiteTenant],
  ['rate limit', suiteRateLimit],
];

async function clearThrottleKeys(redis) {
  let cursor = '0';
  let removed = 0;

  do {
    const [nextCursor, keys] = await redis.scan(
      cursor,
      'MATCH',
      'resolve:rate-limit:*',
      'COUNT',
      500,
    );
    cursor = nextCursor;

    if (keys.length > 0) {
      removed += await redis.unlink(...keys);
    }
  } while (cursor !== '0');

  return removed;
}

async function main() {
  const redis = new Redis({
    host: REDIS_HOST,
    port: REDIS_PORT,
    maxRetriesPerRequest: 2,
  });

  const ctx = {};
  let aborted = false;

  console.log(`Verification target: ${process.env.VERIFY_BASE_URL ?? 'http://localhost:5000'}`);
  console.log(`Resetting only Redis keys matching resolve:rate-limit:* before each suite (${REDIS_HOST}:${REDIS_PORT})`);

  try {
    for (const [name, suite] of suites) {
      const cleared = await clearThrottleKeys(redis);
      console.log(`\n[throttle reset before ${name}: removed ${cleared} key(s)]`);

      const failuresBefore = state.failed;
      try {
        await suite(ctx);
      } catch (error) {
        state.failed += 1;
        state.failures.push(`${name}: uncaught exception`);
        console.error(`\nUNCAUGHT EXCEPTION in suite ${name}:`);
        console.error(error);
        aborted = true;
      }

      if (state.failed > failuresBefore) {
        console.log(`\nSuite ${name} recorded ${state.failed - failuresBefore} failure(s).`);
      }

      if (aborted) {
        break;
      }
    }
  } finally {
    await redis.quit().catch(() => undefined);
  }

  section('Verification summary');
  console.log(
    `Checks passed: ${state.passed}; failed: ${state.failed}; total: ${state.passed + state.failed}`,
  );
  if (state.failures.length > 0) {
    console.log('Failed checks:');
    for (const failure of state.failures) {
      console.log(`  - ${failure}`);
    }
  }
  process.exitCode = state.failed > 0 || aborted ? 1 : 0;
}

await main();
