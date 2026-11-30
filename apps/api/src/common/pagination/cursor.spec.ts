import { localDateSchema } from '@expenses/shared';
import { describe, expect, it } from 'vitest';

import { decodeCursor, encodeCursor, hashFilters } from './cursor';

const scope = { sort: 'occurredOn:desc', filtersHash: hashFilters({ q: 'coffee' }) };
const position = { key: '2026-06-15', id: '01890a5d-ac96-774b-bcce-b302099a8057' };
const encode = (payload: unknown) => Buffer.from(JSON.stringify(payload)).toString('base64url');

describe('hashFilters', () => {
  it('ignores the order of keys and of repeated values, and absent filters', () => {
    const hash = hashFilters({ from: '2026-01-01', tagId: ['a', 'b'] });

    expect(hashFilters({ tagId: ['b', 'a'], from: '2026-01-01', q: undefined })).toBe(hash);
  });

  it.each([
    [{ from: '2026-01-02', tagId: ['a', 'b'] }],
    [{ to: '2026-01-01', tagId: ['a', 'b'] }],
    [{ from: '2026-01-01', tagId: ['a'] }],
    [{ from: '2026-01-01' }],
    [{}],
  ])('differs for %j', (filters) => {
    expect(hashFilters(filters)).not.toBe(hashFilters({ from: '2026-01-01', tagId: ['a', 'b'] }));
  });
});

describe('cursors', () => {
  const rejected = (cursor: string, expected = scope) => {
    expect(() => decodeCursor(cursor, expected, localDateSchema)).toThrow(
      expect.objectContaining({
        code: 'VALIDATION_FAILED',
        errors: [expect.objectContaining({ path: 'cursor' })],
      }) as Error,
    );
  };

  it('return the position they were made from', () => {
    const cursor = encodeCursor(scope, position);

    expect(cursor).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodeCursor(cursor, scope, localDateSchema)).toEqual(position);
  });

  it('are refused with another sort or other filters', () => {
    const cursor = encodeCursor(scope, position);

    rejected(cursor, { ...scope, sort: 'occurredOn:asc' });
    rejected(cursor, { ...scope, filtersHash: hashFilters({ q: 'tea' }) });
  });

  const payload = { sort: scope.sort, k: position.key, id: position.id, f: scope.filtersHash };

  it.each([
    ['not JSON', 'bm9wZQ'],
    ['not an object', encode(null)],
    ['without an id', encode({ ...payload, id: undefined })],
    ['with a bad id', encode({ ...payload, id: '1 OR 1=1' })],
    ['with a bad key', encode({ ...payload, k: '2026-02-30' })],
    ['with a number for a key', encode({ ...payload, k: 5 })],
  ])('are refused when %s', (_name, cursor) => {
    rejected(cursor);
  });
});
