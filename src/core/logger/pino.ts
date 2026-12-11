import type { FactoryProvider } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import pino from 'pino';
import type { Logger } from 'pino';

import appConfig from '../../config/app.config.js';
import { ContextService } from '../context/context.service.js';
import { PINO_LOGGER } from './logger.constants.js';

export const pinoProvider: FactoryProvider<Logger> = {
  provide: PINO_LOGGER,

  inject: [appConfig.KEY, ContextService],

  useFactory: (
    config: ConfigType<typeof appConfig>,
    contextService: ContextService,
  ) => {
    const isDevelopment = config.environment === 'development';

    return pino({
      level: config.logLevel,

      base: {
        service: config.name,
        environment: config.environment,
        pid: process.pid,
      },

      timestamp: pino.stdTimeFunctions.isoTime,

      mixin() {
        const requestId = contextService.getRequestId();

        return requestId ? { requestId } : {};
      },

      redact: {
        paths: [
          'password',
          'token',
          'authorization',
          'cookie',
          'req.headers.authorization',
          'req.headers.cookie',
          'res.headers["set-cookie"]',
          'body.password',
          'data.password',
          'data.token',
          'data.authorization',
          'data.cookie',
          'passwordHash',
          'data.passwordHash',
          'body.passwordHash',
          'req.body.password',
          'req.body.passwordHash',
        ],
        censor: '[REDACTED]',
      },

      ...(isDevelopment && {
        transport: {
          target: 'pino-pretty',
          options: {
            colorize: true,
            translateTime: 'SYS:HH:MM:ss.l',
            ignore: 'pid,hostname,service,environment',
          },
        },
      }),
    });
  },
};
