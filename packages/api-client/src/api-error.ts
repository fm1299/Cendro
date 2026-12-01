import { clientProblemDetailsSchema, type ErrorCode, type FieldError } from '@expenses/shared';

export type ApiErrorInit = {
  status: number;
  code: ErrorCode;
  errors?: FieldError[] | undefined;
  details?: Record<string, unknown> | undefined;
  requestId?: string | null | undefined;
};

/**
 * What every failed call throws. `code` is the contract: clients look their message up by it and never show
 * the server's `detail` (ARCHITECTURE §5.4). `status` is 0 when no response arrived.
 */
export class ApiError extends Error {
  override readonly name = 'ApiError';
  readonly status: number;
  readonly code: ErrorCode;
  readonly errors: FieldError[];
  readonly details: Record<string, unknown>;
  readonly requestId: string | null;

  constructor({ status, code, errors, details, requestId }: ApiErrorInit) {
    super(code);
    this.status = status;
    this.code = code;
    this.errors = errors ?? [];
    this.details = details ?? {};
    this.requestId = requestId ?? null;
  }

  /** The request never got an answer: offline, DNS, a refused connection. */
  static network(): ApiError {
    return new ApiError({ status: 0, code: 'SERVICE_UNAVAILABLE' });
  }

  /** The answer was a success, but not what the contract says it looks like. */
  static unexpectedBody(status: number): ApiError {
    return new ApiError({ status, code: 'INTERNAL' });
  }

  get isNetworkError(): boolean {
    return this.status === 0;
  }
}

export function isApiError(value: unknown): value is ApiError {
  return value instanceof ApiError;
}

/**
 * Reads a failed response. It is parsed with the lenient schema, so that a code added after this client was
 * released becomes INTERNAL. Anything that isn't a problem at all, such as a proxy's error page, does too.
 */
export async function readApiError(response: Response): Promise<ApiError> {
  let body: unknown;
  try {
    body = JSON.parse(await response.text());
  } catch {
    body = null;
  }
  const problem = clientProblemDetailsSchema.safeParse(body);
  if (!problem.success) {
    return new ApiError({ status: response.status, code: 'INTERNAL' });
  }
  const { code, errors, details, requestId } = problem.data;
  return new ApiError({ status: response.status, code, errors, details, requestId });
}
