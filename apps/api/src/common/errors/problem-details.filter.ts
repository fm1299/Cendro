import type { ErrorCode, ProblemDetails } from '@expenses/shared';
import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import type { Request, Response } from 'express';
import { ZodError } from 'zod';

import { AppError } from './app-error';

const TITLES: Record<ErrorCode, string> = {
  MALFORMED_REQUEST: 'Malformed request',
  VALIDATION_FAILED: 'Validation failed',
  FX_RATE_UNAVAILABLE: 'Exchange rate unavailable',
  INVALID_CREDENTIALS: 'Invalid credentials',
  UNAUTHENTICATED: 'Authentication required',
  TOKEN_EXPIRED: 'Access token expired',
  FORBIDDEN: 'Forbidden',
  ACCOUNT_DISABLED: 'Account disabled',
  DEMO_RESTRICTED: 'Not available in the demo',
  AI_DISABLED: 'AI features are off',
  NOT_FOUND: 'Not found',
  EMAIL_TAKEN: 'Email already registered',
  ID_CONFLICT: 'Id already used',
  VERSION_CONFLICT: 'Version conflict',
  NAME_TAKEN: 'Name already used',
  SYNC_CURSOR_EXPIRED: 'Sync cursor expired',
  PAYLOAD_TOO_LARGE: 'Payload too large',
  UNSUPPORTED_MEDIA_TYPE: 'Unsupported media type',
  RATE_LIMITED: 'Too many requests',
  AI_QUOTA_EXCEEDED: 'AI quota exceeded',
  INTERNAL: 'Internal server error',
  AI_OUTPUT_INVALID: 'Invalid AI response',
  AI_UNAVAILABLE: 'AI unavailable',
  SERVICE_UNAVAILABLE: 'Service unavailable',
};

// Exceptions raised by Nest itself, such as for an unknown route or by the throttler.
const CODE_BY_HTTP_STATUS = new Map<number, ErrorCode>([
  [400, 'MALFORMED_REQUEST'],
  [401, 'UNAUTHENTICATED'],
  [403, 'FORBIDDEN'],
  [404, 'NOT_FOUND'],
  [413, 'PAYLOAD_TOO_LARGE'],
  [415, 'UNSUPPORTED_MEDIA_TYPE'],
  [429, 'RATE_LIMITED'],
  [503, 'SERVICE_UNAVAILABLE'],
]);

/** body-parser errors say what kind they are and that their status is meant for the client. */
function bodyParserStatus(exception: unknown): number | null {
  if (
    exception instanceof Error &&
    'type' in exception &&
    'expose' in exception &&
    exception.expose === true &&
    'status' in exception &&
    typeof exception.status === 'number' &&
    exception.status >= 400 &&
    exception.status < 500
  ) {
    return exception.status;
  }
  return null;
}

function toAppError(exception: unknown): AppError {
  if (exception instanceof AppError) {
    return exception;
  }
  if (exception instanceof ZodError) {
    return new AppError('VALIDATION_FAILED', {
      detail: 'One or more fields are invalid.',
      errors: exception.issues.map((issue) => ({
        path: issue.path.map(String).join('.'),
        code: issue.code,
        message: issue.message,
      })),
    });
  }
  // The messages of the remaining errors are dropped: they can quote the request or internals.
  if (exception instanceof HttpException) {
    return new AppError(CODE_BY_HTTP_STATUS.get(exception.getStatus()) ?? 'INTERNAL');
  }
  const status = bodyParserStatus(exception);
  if (status !== null) {
    return new AppError(CODE_BY_HTTP_STATUS.get(status) ?? 'MALFORMED_REQUEST');
  }
  return new AppError('INTERNAL');
}

/** Turns every error into an RFC 9457 `application/problem+json` response (ADR-0009). */
@Catch()
export class ProblemDetailsFilter implements ExceptionFilter {
  private readonly logger = new Logger(ProblemDetailsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();
    const error = toAppError(exception);
    const requestId = req.context?.requestId ?? '';

    if (error.code === 'INTERNAL') {
      this.logger.error({ err: exception, requestId }, 'Unhandled error');
    } else if (error.code === 'SERVICE_UNAVAILABLE') {
      this.logger.error({ err: error.cause, requestId }, 'Dependency unavailable');
    }
    res.locals.errorCode = error.code;

    // A streamed response has already started, so cutting it off is the only way to show it failed.
    if (res.headersSent) {
      res.destroy();
      return;
    }

    const retryAfter = error.details?.retryAfterSeconds;
    if (typeof retryAfter === 'number') {
      res.setHeader('Retry-After', Math.ceil(retryAfter));
    }

    const internal = error.code === 'INTERNAL';
    const problem: ProblemDetails = {
      type: 'about:blank',
      title: TITLES[error.code],
      status: error.status,
      code: error.code,
      detail: internal ? 'An unexpected error occurred.' : error.detail,
      requestId,
      errors: internal ? undefined : error.errors,
      details: internal ? undefined : error.details,
    };
    res.status(error.status).type('application/problem+json').json(problem);
  }
}
