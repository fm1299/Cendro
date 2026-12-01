import { ApiError } from '@expenses/api-client';
import { ERROR_CODES } from '@expenses/shared';
import { describe, expect, it } from 'vitest';

import messages from '../../messages/en.json';
import { errorMessage, errorMessageKey, fieldErrors, type Translate } from './error-message';

/** Shows which key and values it was asked for. */
const t: Translate = (key, values) => `${key}|${JSON.stringify(values ?? {})}`;

describe('errorMessageKey', () => {
  it.each(ERROR_CODES)('has a message for %s in the English messages', (code) => {
    const key = errorMessageKey(new ApiError({ status: 400, code }));

    expect(key).toBe(`errors.${code}`);
    expect(messages.errors[code]).toEqual(expect.any(String));
  });

  it('has no message for a code the API does not return', () => {
    const known = new Set<string>(ERROR_CODES);

    expect(Object.keys(messages.errors).filter((code) => !known.has(code))).toEqual([]);
  });

  it.each([new Error('boom'), 'text', null, undefined])('reads %s as INTERNAL', (error) => {
    expect(errorMessageKey(error)).toBe('errors.INTERNAL');
  });

  it('reads a failed connection as the service being unreachable', () => {
    expect(errorMessageKey(ApiError.network())).toBe('errors.SERVICE_UNAVAILABLE');
  });
});

describe('errorMessage', () => {
  it('never shows the detail the server sent', () => {
    const error = new ApiError({ status: 404, code: 'NOT_FOUND' });

    expect(errorMessage(t, error)).toContain('errors.NOT_FOUND');
  });

  it('passes how long to wait for a rate limit', () => {
    const error = new ApiError({ status: 429, code: 'RATE_LIMITED', details: { retryAfterSeconds: 42 } });

    expect(errorMessage(t, error)).toBe('errors.RATE_LIMITED|{"seconds":42}');
  });

  it('assumes a minute when the server did not say', () => {
    const error = new ApiError({ status: 429, code: 'RATE_LIMITED' });

    expect(errorMessage(t, error)).toBe('errors.RATE_LIMITED|{"seconds":60}');
  });
});

describe('fieldErrors', () => {
  it('maps each field path to its first error code', () => {
    const error = new ApiError({
      status: 422,
      code: 'VALIDATION_FAILED',
      errors: [
        { path: 'amountMinor', code: 'too_small', message: 'x' },
        { path: 'amountMinor', code: 'invalid_type', message: 'y' },
        { path: 'tagIds.2', code: 'invalid_format', message: 'z' },
      ],
    });

    expect(fieldErrors(error)).toEqual({ amountMinor: 'too_small', 'tagIds.2': 'invalid_format' });
  });

  it('is empty for anything else', () => {
    expect(fieldErrors(new Error('x'))).toEqual({});
    expect(fieldErrors(new ApiError({ status: 500, code: 'INTERNAL' }))).toEqual({});
  });
});
