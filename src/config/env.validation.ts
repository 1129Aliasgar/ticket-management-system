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
});

export function validateEnv(config: Record<string, unknown>) {
  const { error, value } = envValidationSchema.validate(config, {
    allowUnknown: true,
    abortEarly: false,
  });

  if (error) {
    throw new Error(`Environment validation failed: ${error.message}`);
  }

  return value;
}
