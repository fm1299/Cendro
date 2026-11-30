/**
 * Keyset pagination cursors (ARCHITECTURE §5.1). A cursor holds the sort key and id of the last row of a page,
 * so rows added meanwhile don't shift the next one. It is opaque to clients but not secret, and nothing in it
 * is trusted: the caller still scopes the query by user.
 */
import { createHash } from 'node:crypto';

import { uuidSchema } from '@expenses/shared';
import { z } from 'zod';

import { AppError } from '../errors/app-error';

export type CursorPosition = { key: string; id: string };

export type CursorScope = {
  /** The sort field and direction. */
  sort: string;
  filtersHash: string;
};

const payloadSchema = z.object({ sort: z.string(), k: z.string(), id: uuidSchema, f: z.string() });

/** Equal filters give equal hashes, whatever order their keys and repeated values came in. */
export function hashFilters(filters: Record<string, unknown>): string {
  const canonical = Object.entries(filters)
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => [key, Array.isArray(value) ? [...(value as unknown[])].sort() : value] as const)
    .sort(([a], [b]) => a.localeCompare(b));
  return createHash('sha256').update(JSON.stringify(canonical)).digest('base64url').slice(0, 16);
}

export function encodeCursor({ sort, filtersHash }: CursorScope, { key, id }: CursorPosition): string {
  return Buffer.from(JSON.stringify({ sort, k: key, id, f: filtersHash })).toString('base64url');
}

function invalidCursor(): AppError {
  return new AppError('VALIDATION_FAILED', {
    detail: 'One or more fields are invalid.',
    errors: [{ path: 'cursor', code: 'invalid_cursor', message: 'Start again without a cursor' }],
  });
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/**
 * Reads a cursor back. It must come from the same sort and filters, and `keySchema` checks the key, which
 * ends up in a query.
 */
export function decodeCursor(
  cursor: string,
  scope: CursorScope,
  keySchema: z.ZodType<string>,
): CursorPosition {
  const payload = payloadSchema.safeParse(parseJson(Buffer.from(cursor, 'base64url').toString()));
  if (!payload.success || payload.data.sort !== scope.sort || payload.data.f !== scope.filtersHash) {
    throw invalidCursor();
  }
  const key = keySchema.safeParse(payload.data.k);
  if (!key.success) {
    throw invalidCursor();
  }
  return { key: key.data, id: payload.data.id };
}
