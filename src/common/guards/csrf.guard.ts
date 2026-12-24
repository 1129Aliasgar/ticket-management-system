import {
  ForbiddenException,
  Inject,
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import type { IncomingMessage } from 'node:http';

import appConfig from '../../config/app.config.js';
import { SessionService } from '../../core/session/session.service.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

@Injectable()
export class CsrfGuard implements CanActivate {
  constructor(
    private readonly sessionService: SessionService,
    @Inject(appConfig.KEY)
    private readonly config: ConfigType<typeof appConfig>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<IncomingMessage>();
    const method = (request.method ?? 'GET').toUpperCase();

    if (SAFE_METHODS.has(method)) {
      return true;
    }

    this.validateOrigin(request);

    const sessionId = this.sessionService.getSessionIdFromCookie(request);

    if (!sessionId) {
      return true;
    }

    const session = await this.sessionService.getSession(sessionId);

    if (!session) {
      return true;
    }

    const header = request.headers['x-csrf-token'];
    const provided = Array.isArray(header) ? header[0] : header;

    if (!this.sessionService.verifyCsrfToken(session, provided)) {
      throw new ForbiddenException('Missing or invalid CSRF token');
    }

    return true;
  }

  private validateOrigin(request: IncomingMessage): void {
    const origin = request.headers.origin;

    if (typeof origin === 'string' && origin.length > 0) {
      if (!this.config.corsOrigins.includes(origin)) {
        throw new ForbiddenException('Origin not allowed');
      }

      return;
    }

    const referer = request.headers.referer;

    if (typeof referer === 'string' && referer.length > 0) {
      let refererOrigin: string;

      try {
        refererOrigin = new URL(referer).origin;
      } catch {
        throw new ForbiddenException('Origin not allowed');
      }

      if (!this.config.corsOrigins.includes(refererOrigin)) {
        throw new ForbiddenException('Origin not allowed');
      }
    }
  }
}
