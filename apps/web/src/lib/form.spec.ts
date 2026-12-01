import { ApiError } from '@expenses/api-client';
import { registerRequestSchema } from '@expenses/shared';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import type { Translate } from './error-message';
import { applyServerErrors, issueMessage, schemaResolver } from './form';

/** Shows which key and values it was asked for. */
const t: Translate = (key, values) => (values ? `${key}:${JSON.stringify(values)}` : key);

const valid = {
  email: 'ana@example.com',
  password: 'correct horse battery',
  defaultCurrency: 'EUR',
  timeZone: 'Europe/Madrid',
};

const resolve = (values: object) =>
  // The resolver takes the form's options, which it doesn't use.
  schemaResolver<Record<string, unknown>>(registerRequestSchema, t)(
    values as Record<string, unknown>,
    undefined,
    {} as never,
  );

describe('schemaResolver', () => {
  it('returns the parsed values when the form is valid', async () => {
    const result = await resolve({ ...valid, email: ' ana@example.com ' });

    expect(result).toEqual({ values: valid, errors: {} });
  });

  it('gives each failed field one translated message', async () => {
    const result = await resolve({ ...valid, email: 'nope', password: 'short', defaultCurrency: 'PESOS' });

    expect(result.values).toEqual({});
    expect(result.errors).toEqual({
      email: { type: 'invalid_format', message: 'validation.email' },
      password: { type: 'too_small', message: 'validation.tooShort:{"min":12}' },
      defaultCurrency: { type: 'custom', message: 'validation.invalid' },
    });
  });

  it('reads a missing field as required', async () => {
    const result = await resolve({ ...valid, password: undefined });

    expect(result.errors).toEqual({ password: { type: 'invalid_type', message: 'validation.required' } });
  });

  it('keeps the errors of nested fields where React Hook Form looks for them, by their index', async () => {
    const schema = z.object({ lines: z.array(z.object({ name: z.string().min(1) })) });

    const result = await schemaResolver<Record<string, unknown>>(schema, t)(
      { lines: [{ name: '' }] },
      undefined,
      {} as never,
    );

    expect(result.errors).toEqual({
      lines: { 0: { name: { type: 'too_small', message: 'validation.required' } } },
    });
  });

  it('puts an error about the whole form under root', async () => {
    const schema = z.object({}).refine(() => false, 'No');

    const result = await schemaResolver<Record<string, unknown>>(schema, t)({}, undefined, {} as never);

    expect(result.errors).toEqual({ root: { type: 'custom', message: 'validation.invalid' } });
  });
});

describe('issueMessage', () => {
  const issueOf = (schema: z.ZodType, value: unknown) => {
    const issue = schema.safeParse(value).error?.issues[0];
    if (!issue) {
      throw new Error('The value was valid');
    }
    return issue;
  };

  it.each([
    [z.string().min(1), '', 'validation.required'],
    [z.string().min(3), 'ab', 'validation.tooShort:{"min":3}'],
    [z.string().max(3), 'abcd', 'validation.tooLong:{"max":3}'],
    [z.int().min(5), 3, 'validation.tooSmall:{"min":5}'],
    [z.int().max(5), 8, 'validation.tooBig:{"max":5}'],
    [z.array(z.string()).min(2), ['a'], 'validation.tooFew:{"min":2}'],
    [z.array(z.string()).max(1), ['a', 'b'], 'validation.tooMany:{"max":1}'],
    [z.string(), 4, 'validation.required'],
    [z.email(), 'x', 'validation.email'],
    [z.uuid(), 'x', 'validation.invalid'],
    [z.string().refine(() => false), 'x', 'validation.invalid'],
  ])('describes %#', (schema, value, expected) => {
    expect(issueMessage(t, issueOf(schema, value))).toBe(expected);
  });
});

describe('applyServerErrors', () => {
  const failure = new ApiError({
    status: 422,
    code: 'VALIDATION_FAILED',
    errors: [
      { path: 'amountMinor', code: 'too_small', message: 'x' },
      { path: 'tagIds.2', code: 'invalid_format', message: 'y' },
    ],
  });

  it('marks the fields the API names', () => {
    const setError = vi.fn();

    applyServerErrors(failure, setError, t, (path) => (path === 'amountMinor' ? 'amount' : null));

    expect(setError).toHaveBeenCalledTimes(1);
    expect(setError).toHaveBeenCalledWith('amount', { type: 'too_small', message: 'validation.invalid' });
  });

  it('uses the API’s own names by default', () => {
    const setError = vi.fn();

    applyServerErrors(failure, setError, t);

    expect(setError).toHaveBeenCalledTimes(2);
  });

  it('does nothing for an error that is not about fields', () => {
    const setError = vi.fn();

    applyServerErrors(new Error('x'), setError, t);
    applyServerErrors(new ApiError({ status: 500, code: 'INTERNAL' }), setError, t);

    expect(setError).not.toHaveBeenCalled();
  });
});
