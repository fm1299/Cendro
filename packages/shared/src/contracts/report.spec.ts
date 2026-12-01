import { describe, expect, it } from 'vitest';
import type { z } from 'zod';

import { categoryTotalSchema, reportSummaryQuerySchema, reportSummarySchema } from './report.js';

const failedPaths = (schema: z.ZodType, value: unknown) =>
  schema.safeParse(value).error?.issues.map((issue) => issue.path.join('.'));

const CATEGORY = '01890a5d-ac96-774b-bcce-b302099a8057';

const summary = {
  month: '2026-06',
  currency: 'EUR',
  totalMinor: 3000,
  count: 3,
  byCategory: [
    { categoryId: CATEGORY, totalMinor: 2000, count: 2, pctOfTotal: 66.7 },
    { categoryId: null, totalMinor: 1000, count: 1, pctOfTotal: 33.3 },
  ],
};

describe('reportSummaryQuerySchema', () => {
  it('takes a month, or none', () => {
    expect(reportSummaryQuerySchema.parse({ month: '2026-06' })).toEqual({ month: '2026-06' });
    expect(reportSummaryQuerySchema.parse({})).toEqual({});
  });

  it.each(['2026-13', '2026-00', '2026-6', '26-06', '2026-06-01', '0000-01', ''])('rejects %j', (month) => {
    expect(failedPaths(reportSummaryQuerySchema, { month })).toEqual(['month']);
  });
});

describe('reportSummarySchema', () => {
  it('accepts a month with and without spending', () => {
    expect(reportSummarySchema.parse(summary)).toEqual(summary);
    const empty = { ...summary, totalMinor: 0, count: 0, byCategory: [] };

    expect(reportSummarySchema.parse(empty)).toEqual(empty);
  });

  it.each([
    [{ currency: 'EURO' }, 'currency'],
    [{ totalMinor: 10.5 }, 'totalMinor'],
    [{ totalMinor: -1 }, 'totalMinor'],
    [{ month: '2026-6' }, 'month'],
    [
      { byCategory: [{ categoryId: 'x', totalMinor: 1, count: 1, pctOfTotal: 1 }] },
      'byCategory.0.categoryId',
    ],
  ])('rejects %j', (change, path) => {
    expect(failedPaths(reportSummarySchema, { ...summary, ...change })).toEqual([path]);
  });
});

describe('categoryTotalSchema', () => {
  const total = { categoryId: null, totalMinor: 500, count: 1, pctOfTotal: 50 };

  it('keeps the percentage between 0 and 100', () => {
    expect(categoryTotalSchema.safeParse({ ...total, pctOfTotal: 0 }).success).toBe(true);
    expect(categoryTotalSchema.safeParse({ ...total, pctOfTotal: 100 }).success).toBe(true);
    expect(failedPaths(categoryTotalSchema, { ...total, pctOfTotal: 100.1 })).toEqual(['pctOfTotal']);
    expect(failedPaths(categoryTotalSchema, { ...total, pctOfTotal: -0.1 })).toEqual(['pctOfTotal']);
  });

  it('needs at least one expense', () => {
    expect(failedPaths(categoryTotalSchema, { ...total, count: 0 })).toEqual(['count']);
  });
});
