import { Injectable, NestMiddleware } from '@nestjs/common';

import type { IncomingMessage, ServerResponse } from 'node:http';

@Injectable()
export class SecurityHeadersMiddleware implements NestMiddleware {
  use(req: IncomingMessage, res: ServerResponse, next: () => void) {
    res.setHeader('X-Content-Type-Options', 'nosniff');

    res.setHeader('X-Frame-Options', 'DENY');

    res.setHeader('Referrer-Policy', 'no-referrer');

    res.setHeader('X-XSS-Protection', '0');

    res.setHeader(
      'Permissions-Policy',
      'camera=(), microphone=(), geolocation=()',
    );

    res.removeHeader('X-Powered-By');

    next();
  }
}
