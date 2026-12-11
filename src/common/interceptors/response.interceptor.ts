import { Injectable } from '@nestjs/common';

import type {
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';

import { Reflector } from '@nestjs/core';

import type { Observable } from 'rxjs';
import { map } from 'rxjs';

import type { ServerResponse } from 'node:http';

import { ContextService } from '../../core/context/context.service.js';

import type { SuccessResponse } from '../interfaces/success-response.interface.js';

import { SKIP_RESPONSE_TRANSFORM } from '../decorators/skip-response-transform.decorator.js';

@Injectable()
export class ResponseInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    private readonly contextService: ContextService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const skip = this.reflector.getAllAndOverride<boolean>(
      SKIP_RESPONSE_TRANSFORM,
      [context.getHandler(), context.getClass()],
    );

    if (skip) {
      return next.handle();
    }

    const response = context.switchToHttp().getResponse<ServerResponse>();

    return next.handle().pipe(
      map((data: unknown) => {
        if (response.statusCode === 204) {
          return undefined;
        }

        const result: SuccessResponse<unknown> = {
          success: true,
          statusCode: response.statusCode,
          data: data ?? null,
          requestId: this.contextService.getRequestId(),
          timestamp: new Date().toISOString(),
        };

        return result;
      }),
    );
  }
}
