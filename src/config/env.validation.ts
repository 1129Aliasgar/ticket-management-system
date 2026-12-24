import Joi from 'joi';

export const envValidationSchema = Joi.object({
  NODE_ENV: Joi.string()
    .valid('development', 'production', 'test')
    .default('development'),

  PORT: Joi.number().port().min(1).default(5000),

  APP_NAME: Joi.string().default('resolve-api'),

  MONGODB_URI: Joi.string()
    .uri({
      scheme: ['mongodb', 'mongodb+srv'],
    })
    .required(),

  REDIS_HOST: Joi.string().required(),

  REDIS_PORT: Joi.number().port().min(1).default(6379),

  LOG_LEVEL: Joi.string()
    .valid('debug', 'info', 'warn', 'trace', 'error', 'fatal', 'silent')
    .default('debug'),

  CORS_ORIGINS: Joi.string().default('http://localhost:3000'),

  BODY_LIMIT: Joi.string()
    .pattern(/^[1-9]\d*(kb|mb)$/)
    .default('1mb'),

  SESSION_COOKIE_NAME: Joi.string()
    .pattern(/^[A-Za-z0-9_-]{1,64}$/)
    .default('resolve_sid'),

  SESSION_TTL_SECONDS: Joi.number()
    .integer()
    .min(60)
    .max(2_592_000)
    .default(604800),

  CACHE_TTL_SECONDS: Joi.number().integer().min(1).max(3600).default(60),

  COOKIE_SECURE: Joi.boolean().default(false),

  COOKIE_SAME_SITE: Joi.string().valid('lax', 'strict', 'none').default('lax'),

  SWAGGER_ENABLED: Joi.boolean().default(true),
});

export function validateEnv(config: Record<string, unknown>) {
  const { error, value } = envValidationSchema.validate(config, {
    allowUnknown: true,
    abortEarly: false,
  });

  if (error) {
    throw new Error(`Environment validation failed: ${error.message}`);
  }

  return value as Record<string, unknown>;
}
