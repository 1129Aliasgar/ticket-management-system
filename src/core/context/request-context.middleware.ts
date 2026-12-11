import { Injectable, Logger, NestMiddleware } from '@nestjs/common';

import { randomUUID } from 'node:crypto';

import type { IncomingMessage, ServerResponse } from 'node:http';

import { ContextService } from './context.service.js';

@Injectable()
export class RequestContextMiddleware implements NestMiddleware {
  private readonly logger = new Logger('HTTP');

  constructor(private readonly contextService: ContextService) {}

  use(req: IncomingMessage, res: ServerResponse, next: () => void) {
    const requestId = randomUUID();
    const startTime = performance.now();

    res.setHeader('X-Request-Id', requestId);

    this.contextService.run({ requestId, startTime }, () => {
      let logged = false;

      const logResponse = (aborted: boolean) => {
        if (logged) return;
        logged = true;

        const durationMs = Number((performance.now() - startTime).toFixed(2));

        const metadata = {
          requestId,
          method: req.method,
          path: req.url?.split('?')[0],
          statusCode: aborted ? null : res.statusCode,
          durationMs,
          aborted,
        };

        if (aborted || res.statusCode >= 500) {
          this.logger.error(metadata);
        } else if (res.statusCode >= 400) {
          this.logger.warn(metadata);
        } else {
          this.logger.log(metadata);
        }
      };

      res.once('finish', () => logResponse(false));

      res.once('close', () => {
        if (!res.writableFinished) {
          logResponse(true);
        }
      });

      next();
    });
  }
}
