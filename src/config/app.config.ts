import { registerAs } from '@nestjs/config';

export default registerAs('app', () => ({
  name: process.env.APP_NAME!,
  port: Number(process.env.PORT),
  environment: process.env.NODE_ENV!,
  logLevel: process.env.LOG_LEVEL!,
  corsOrigins: (process.env.CORS_ORIGINS ?? 'http://localhost:3000')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  bodyLimit: process.env.BODY_LIMIT ?? '1mb',
}));
