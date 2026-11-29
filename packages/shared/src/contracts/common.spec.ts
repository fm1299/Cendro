import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import {
  localDateSchema,
  localeSchema,
  moneySchema,
  pageSchema,
  timestampSchema,
  timeZoneSchema,
  uuidSchema,
  yearMonthSchema,
} from './common.js';

const failedPaths = (schema: z.ZodType, value: unknown) =>
  schema.safeParse(value).error?.issues.map((issue) => issue.path.join('.'));

describe('scalar schemas', () => {
  it.each([
    ['uuid v7', uuidSchema, '01890a5d-ac96-774b-bcce-b302099a8057'],
    ['uuid v5', uuidSchema, '2ed6657d-e927-568b-95e1-2665a8aea6a2'],
    ['date', localDateSchema, '2028-02-29'],
    ['month', yearMonthSchema, '2026-12'],
    ['timestamp', timestampSchema, '2026-06-15T09:30:00Z'],
    ['time zone', timeZoneSchema, 'America/Santiago'],
    ['locale', localeSchema, 'es-CL'],
  ])('accepts a %s', (_name, schema, value) => {
    expect(schema.parse(value)).toBe(value);
  });

  it.each([
    ['uuid', uuidSchema, '123'],
    ['date', localDateSchema, '2026-2-1'],
    ['month', yearMonthSchema, '2026-13'],
    ['month in year 0', yearMonthSchema, '0000-01'],
    ['timestamp with an offset', timestampSchema, '2026-06-15T09:30:00+02:00'],
    ['timestamp without a zone', timestampSchema, '2026-06-15T09:30:00'],
    ['time zone', timeZoneSchema, 'Mars/Olympus_Mons'],
    ['locale', localeSchema, 'english (US)'],
  ])('rejects a bad %s', (_name, schema, value) => {
    expect(schema.safeParse(value).success).toBe(false);
  });
});

describe('moneySchema', () => {
  it('accepts a positive integer amount', () => {
    expect(moneySchema.parse({ amountMinor: 500, currency: 'JPY' })).toEqual({
      amountMinor: 500,
      currency: 'JPY',
    });
  });

  it.each([
    [{ amountMinor: -1, currency: 'USD' }, 'amountMinor'],
    [{ amountMinor: 1.5, currency: 'USD' }, 'amountMinor'],
    [{ amountMinor: 1, currency: 'US$' }, 'currency'],
  ])('rejects %j', (value, path) => {
    expect(failedPaths(moneySchema, value)).toEqual([path]);
  });
});

describe('pageSchema', () => {
  const page = pageSchema(z.object({ name: z.string() }));

  it('accepts a page with or without a next cursor', () => {
    expect(page.safeParse({ items: [{ name: 'a' }], nextCursor: 'abc' }).success).toBe(true);
    expect(page.safeParse({ items: [], nextCursor: null }).success).toBe(true);
  });

  it('points at the bad item', () => {
    expect(failedPaths(page, { items: [{ name: 1 }], nextCursor: null })).toEqual(['items.0.name']);
  });
});
