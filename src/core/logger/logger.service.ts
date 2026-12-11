import { Inject, Injectable } from '@nestjs/common';
import type { LoggerService } from '@nestjs/common';
import type { Logger } from 'pino';

import { PINO_LOGGER } from './logger.constants.js';

@Injectable()
export class AppLogger implements LoggerService {
  constructor(
    @Inject(PINO_LOGGER)
    private readonly logger: Logger,
  ) {}

  log(message: any, ...optionalParams: any[]) {
    this.write('info', message, optionalParams);
  }

  error(message: any, ...optionalParams: any[]) {
    this.write('error', message, optionalParams);
  }

  warn(message: any, ...optionalParams: any[]) {
    this.write('warn', message, optionalParams);
  }

  debug(message: any, ...optionalParams: any[]) {
    this.write('debug', message, optionalParams);
  }

  verbose(message: any, ...optionalParams: any[]) {
    this.write('trace', message, optionalParams);
  }

  fatal(message: any, ...optionalParams: any[]) {
    this.write('fatal', message, optionalParams);
  }

  private write(
    level: 'info' | 'error' | 'warn' | 'debug' | 'trace' | 'fatal',
    message: unknown,
    params: unknown[],
  ) {
    const lastParam = params.at(-1);

    const context = typeof lastParam === 'string' ? lastParam : undefined;

    const extraParams = context ? params.slice(0, -1) : params;

    const metadata = {
      ...(context && { context }),
      ...(extraParams.length && { params: extraParams }),
    };

    if (message instanceof Error) {
      this.logger[level]({ ...metadata, err: message }, message.message);
    } else if (typeof message === 'string') {
      this.logger[level](metadata, message);
    } else {
      this.logger[level]({
        ...metadata,
        data: message,
      });
    }
  }
}
