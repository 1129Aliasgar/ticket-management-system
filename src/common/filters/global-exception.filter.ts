import { Catch, HttpException, HttpStatus, Logger } from '@nestjs/common';

import type { ExceptionFilter, ArgumentsHost } from '@nestjs/common';

import { HttpAdapterHost } from '@nestjs/core';

import { randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';

import { ContextService } from '../../core/context/context.service.js';
import type { ErrorResponse } from '../interfaces/error-response.interface.js';

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name);

  constructor(
    private readonly adapterHost: HttpAdapterHost,
    private readonly contextService: ContextService,
  ) {}

  catch(exception: unknown, host: ArgumentsHost) {
    const { httpAdapter } = this.adapterHost;

    const ctx = host.switchToHttp();

    const request = ctx.getRequest<IncomingMessage>();
    const response = ctx.getResponse();

    const isHttpException = exception instanceof HttpException;

    const statusCode = isHttpException
      ? exception.getStatus()
      : HttpStatus.INTERNAL_SERVER_ERROR;

    let message: string | string[] = 'Internal server error';

    let error = 'Internal Server Error';

    if (isHttpException && statusCode < 500) {
      const exceptionResponse = exception.getResponse();

      if (typeof exceptionResponse === 'string') {
        message = exceptionResponse;
        error = exception.name;
      } else {
        const body = exceptionResponse as {
          message?: string | string[];
          error?: string;
        };

        message = body.message ?? exception.message;
        error = body.error ?? exception.name;
      }
    }

    const requestId =
      this.contextService.getRequestId() ??
      (typeof response.getHeader?.('X-Request-Id') === 'string'
        ? (response.getHeader('X-Request-Id') as string)
        : randomUUID());

    if (typeof response.setHeader === 'function') {
      response.setHeader('X-Request-Id', requestId);
    }

    const originalUrl = (request as IncomingMessage & { originalUrl?: string })
      .originalUrl;

    const errorResponse: ErrorResponse = {
      success: false,
      statusCode,
      message,
      error,
      requestId,
      path: (originalUrl ?? request.url ?? '').split('?')[0],
      timestamp: new Date().toISOString(),
    };

    if (statusCode >= 500) {
      this.logger.error(
        exception instanceof Error
          ? exception
          : 'Unexpected application exception',
      );
    }

    if (httpAdapter.isHeadersSent(response)) {
      httpAdapter.end(response);
      return;
    }

    httpAdapter.reply(response, errorResponse, statusCode);
  }
}
