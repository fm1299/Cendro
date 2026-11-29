import { ERROR_STATUS_BY_CODE, type ErrorCode, type FieldError } from '@expenses/shared';

export type AppErrorOptions = {
  /** Sent to the client, so it must never hold internal or another user's information. */
  detail?: string;
  /** Data specific to the code, such as `current` or `retryAfterSeconds`. Also sent to the client. */
  details?: Record<string, unknown>;
  errors?: FieldError[];
  /** Logged for server errors, never sent. */
  cause?: unknown;
};

/** The only error services should throw. The code decides the HTTP status. */
export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly detail: string | undefined;
  readonly details: Record<string, unknown> | undefined;
  readonly errors: FieldError[] | undefined;

  constructor(code: ErrorCode, options: AppErrorOptions = {}) {
    super(options.detail ?? code, { cause: options.cause });
    this.name = 'AppError';
    this.code = code;
    this.status = ERROR_STATUS_BY_CODE[code];
    this.detail = options.detail;
    this.details = options.details;
    this.errors = options.errors;
  }
}
