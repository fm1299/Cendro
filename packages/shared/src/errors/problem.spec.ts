import { describe, expect, it } from 'vitest';

import { ERROR_CODES, ERROR_STATUS_BY_CODE } from './codes.js';
import { clientProblemDetailsSchema, problemDetailsSchema } from './problem.js';

const problem = {
  type: 'about:blank',
  title: 'Validation failed',
  status: 422,
  code: 'VALIDATION_FAILED',
  detail: 'One or more fields are invalid.',
  requestId: '01890a5d-ac96-774b-bcce-b302099a8057',
  errors: [{ path: 'amountMinor', code: 'too_small', message: 'Must be greater than 0' }],
  details: {},
};

const failedPaths = (value: unknown) =>
  problemDetailsSchema.safeParse(value).error?.issues.map((issue) => issue.path.join('.'));

describe('error codes', () => {
  it('maps each code to an HTTP error status', () => {
    expect(ERROR_CODES).toHaveLength(24);
    for (const code of ERROR_CODES) {
      expect(code).toMatch(/^[A-Z]+(_[A-Z]+)*$/);
      expect(ERROR_STATUS_BY_CODE[code]).toBeGreaterThanOrEqual(400);
      expect(ERROR_STATUS_BY_CODE[code]).toBeLessThan(600);
    }
  });

  it.each([
    ['VALIDATION_FAILED', 422],
    ['NOT_FOUND', 404],
    ['VERSION_CONFLICT', 409],
    ['SYNC_CURSOR_EXPIRED', 410],
    ['RATE_LIMITED', 429],
    ['INTERNAL', 500],
  ] as const)('gives %s the status %i', (code, status) => {
    expect(ERROR_STATUS_BY_CODE[code]).toBe(status);
  });
});

describe('problemDetailsSchema', () => {
  it('accepts a full and a minimal problem', () => {
    const { type, title, requestId } = problem;
    const minimal = { type, title, requestId, status: 404, code: 'NOT_FOUND' };

    expect(problemDetailsSchema.parse(problem)).toEqual(problem);
    expect(problemDetailsSchema.parse(minimal)).toEqual(minimal);
  });

  it.each([
    [{ code: 'SOMETHING_ELSE' }, 'code'],
    [{ status: 200 }, 'status'],
    [{ requestId: undefined }, 'requestId'],
    [{ errors: [{ path: 'a', code: 'b' }] }, 'errors.0.message'],
  ])('rejects %j', (change, path) => {
    expect(failedPaths({ ...problem, ...change })).toEqual([path]);
  });
});

describe('clientProblemDetailsSchema', () => {
  it('keeps a known code', () => {
    expect(clientProblemDetailsSchema.parse(problem)).toEqual(problem);
  });

  it('reads an unknown code as INTERNAL and keeps the rest', () => {
    const newer = { ...problem, status: 409, code: 'ADDED_LATER' };

    expect(clientProblemDetailsSchema.parse(newer)).toEqual({ ...newer, code: 'INTERNAL' });
  });

  it.each([undefined, 42])('still rejects the code %j', (code) => {
    expect(clientProblemDetailsSchema.safeParse({ ...problem, code }).success).toBe(false);
  });
});
