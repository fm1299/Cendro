import { describe, expect, it } from 'vitest';

import { ApiError, isApiError, readApiError } from './api-error.js';
import { problemResponse } from '../test/support.js';

describe('readApiError', () => {
  it('turns a problem into an ApiError with everything the client needs', async () => {
    const response = problemResponse(422, 'VALIDATION_FAILED', {
      errors: [{ path: 'amountMinor', code: 'too_small', message: 'Must be greater than 0' }],
      details: { hint: 1 },
    });

    const error = await readApiError(response);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 422,
      code: 'VALIDATION_FAILED',
      requestId: 'req-1',
      details: { hint: 1 },
      errors: [{ path: 'amountMinor', code: 'too_small', message: 'Must be greater than 0' }],
    });
    expect(error.message).toBe('VALIDATION_FAILED');
    expect(isApiError(error)).toBe(true);
    expect(error.isNetworkError).toBe(false);
  });

  it('reads a code it does not know as INTERNAL and keeps the rest', async () => {
    const error = await readApiError(problemResponse(409, 'ADDED_LATER', { details: { current: 1 } }));

    expect(error).toMatchObject({
      status: 409,
      code: 'INTERNAL',
      requestId: 'req-1',
      details: { current: 1 },
    });
  });

  it.each([
    ['an HTML error page', '<html>Bad gateway</html>'],
    ['an empty body', ''],
    ['JSON that is not a problem', '{"message":"nope"}'],
  ])('reads %s as INTERNAL with the response status', async (_name, text) => {
    const error = await readApiError(new Response(text, { status: 502 }));

    expect(error).toMatchObject({ status: 502, code: 'INTERNAL', errors: [], details: {}, requestId: null });
  });
});

describe('ApiError', () => {
  it('describes a request that got no answer', () => {
    const error = ApiError.network();

    expect(error).toMatchObject({ status: 0, code: 'SERVICE_UNAVAILABLE' });
    expect(error.isNetworkError).toBe(true);
  });

  it('describes a success with the wrong shape as INTERNAL', () => {
    expect(ApiError.unexpectedBody(200)).toMatchObject({ status: 200, code: 'INTERNAL' });
  });

  it('is not confused with other errors', () => {
    expect(isApiError(new Error('x'))).toBe(false);
    expect(isApiError(null)).toBe(false);
  });
});
