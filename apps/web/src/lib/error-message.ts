import { ApiError } from '@expenses/api-client';
import { ERROR_CODES, type ErrorCode } from '@expenses/shared';

/** Looks up a message in `messages/en.json`, the way `useTranslations()` does. */
export type Translate = (key: string, values?: Record<string, string | number>) => string;

const KNOWN_CODES = new Set<string>(ERROR_CODES);

/**
 * The message key for a failure. The user sees text chosen by the error's `code` and never the server's
 * `detail` (ARCHITECTURE §5.4). Anything that isn't an ApiError is an unexpected failure.
 */
export function errorMessageKey(error: unknown): `errors.${ErrorCode}` {
  const code = error instanceof ApiError && KNOWN_CODES.has(error.code) ? error.code : 'INTERNAL';
  return `errors.${code}`;
}

/** The text to show for a failure, with the details some codes need to be helpful. */
export function errorMessage(t: Translate, error: unknown): string {
  const seconds = error instanceof ApiError ? error.details.retryAfterSeconds : undefined;
  return t(errorMessageKey(error), { seconds: typeof seconds === 'number' ? seconds : 60 });
}

/** The server's validation errors by field path, for highlighting the fields they belong to. */
export function fieldErrors(error: unknown): Record<string, string> {
  const byPath: Record<string, string> = {};
  if (error instanceof ApiError) {
    for (const { path, code } of error.errors) {
      byPath[path] ??= code;
    }
  }
  return byPath;
}
