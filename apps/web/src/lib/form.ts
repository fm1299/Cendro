import { ApiError } from '@expenses/api-client';
import type { FieldErrors, FieldValues, Path, Resolver, UseFormSetError } from 'react-hook-form';
import type { z } from 'zod';

import type { Translate } from './error-message';

/** The shape of a Zod issue that the messages below read. */
type Issue = {
  code: string;
  path: PropertyKey[];
  origin?: string;
  minimum?: number | bigint;
  maximum?: number | bigint;
  format?: string;
  input?: unknown;
};

/**
 * The text for a field that failed validation. The schemas are the shared contracts, whose own messages are
 * in English and meant for logs, so the text comes from the issue's code (NFR-USA-3).
 */
export function issueMessage(t: Translate, issue: Issue): string {
  switch (issue.code) {
    case 'invalid_type':
      return t('validation.required');
    case 'too_small': {
      const min = Number(issue.minimum);
      if (issue.origin === 'string') {
        return min <= 1 ? t('validation.required') : t('validation.tooShort', { min });
      }
      return issue.origin === 'array' ? t('validation.tooFew', { min }) : t('validation.tooSmall', { min });
    }
    case 'too_big': {
      const max = Number(issue.maximum);
      if (issue.origin === 'string') {
        return t('validation.tooLong', { max });
      }
      return issue.origin === 'array' ? t('validation.tooMany', { max }) : t('validation.tooBig', { max });
    }
    case 'invalid_format':
      return issue.format === 'email' ? t('validation.email') : t('validation.invalid');
    default:
      return t('validation.invalid');
  }
}

/**
 * Validates a form with a shared schema. Each field's message is translated, and the first failure of a field
 * is the one shown.
 */
export function schemaResolver<TValues extends FieldValues>(
  schema: z.ZodType,
  t: Translate,
): Resolver<TValues> {
  return (values) => {
    const result = schema.safeParse(values);
    if (result.success) {
      return { values: result.data as TValues, errors: {} };
    }
    const errors: Record<string, unknown> = {};
    for (const issue of result.error.issues) {
      const name = issue.path.join('.');
      if (!(name in errors)) {
        errors[name] = { type: issue.code, message: issueMessage(t, issue) };
      }
    }
    return { values: {}, errors: expandPaths(errors) as FieldErrors<TValues> };
  };
}

/** Turns `{ 'a.b': x }` into `{ a: { b: x } }`, which is how React Hook Form keeps the errors of nested fields. */
function expandPaths(flat: Record<string, unknown>): Record<string, unknown> {
  const root: Record<string, unknown> = {};
  for (const [path, error] of Object.entries(flat)) {
    const keys = path === '' ? ['root'] : path.split('.');
    let node = root;
    for (const key of keys.slice(0, -1)) {
      node[key] ??= {};
      node = node[key] as Record<string, unknown>;
    }
    node[keys[keys.length - 1] ?? 'root'] = error;
  }
  return root;
}

/**
 * Marks the fields the API says are invalid. It names them by code, not by text, so a generic message is
 * shown. Fields the form doesn't have are left to the message above the form.
 */
export function applyServerErrors<TValues extends FieldValues>(
  error: unknown,
  setError: UseFormSetError<TValues>,
  t: Translate,
  fieldFor: (path: string) => Path<TValues> | null = (path) => path as Path<TValues>,
): void {
  if (!(error instanceof ApiError)) {
    return;
  }
  for (const { path, code } of error.errors) {
    const field = fieldFor(path);
    if (field !== null) {
      setError(field, { type: code, message: t('validation.invalid') });
    }
  }
}
