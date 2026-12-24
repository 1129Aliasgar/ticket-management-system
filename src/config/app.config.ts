import { registerAs } from '@nestjs/config';

export type SameSitePolicy = 'lax' | 'strict' | 'none';

function parseBoolean(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined) return fallback;
  return value === 'true' || value === '1';
}

export default registerAs('app', () => {
  const environment = process.env.NODE_ENV ?? 'development';

  return {
    name: process.env.APP_NAME ?? 'resolve-api',
    port: Number(process.env.PORT ?? 5000),
    environment,
    logLevel: process.env.LOG_LEVEL ?? 'debug',
    corsOrigins: (process.env.CORS_ORIGINS ?? 'http://localhost:3000')
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
    bodyLimit: process.env.BODY_LIMIT ?? '1mb',

    sessionCookieName: process.env.SESSION_COOKIE_NAME ?? 'resolve_sid',
    sessionTtlSeconds: Number(process.env.SESSION_TTL_SECONDS ?? 604800),
    cacheTtlSeconds: Number(process.env.CACHE_TTL_SECONDS ?? 60),
    cookieSecure: parseBoolean(
      process.env.COOKIE_SECURE,
      environment === 'production',
    ),
    cookieSameSite: (process.env.COOKIE_SAME_SITE ?? 'lax') as SameSitePolicy,
    swaggerEnabled: parseBoolean(process.env.SWAGGER_ENABLED, true),
  };
});
