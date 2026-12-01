import { describe, expect, it } from 'vitest';

import { buildSummary, percentOf } from './summary';

const A = '01890a5d-ac96-774b-bcce-b302099a8001';
const B = '01890a5d-ac96-774b-bcce-b302099a8002';

describe('percentOf', () => {
  it.each([
    [1, 3, 33.3],
    [2, 3, 66.7],
    [1, 8, 12.5],
    [1, 16, 6.3],
    [1, 1000, 0.1],
    [1, 10_000, 0],
    [5, 10, 50],
    [10, 10, 100],
    [0, 10, 0],
  ])('is %i of %i = %f', (part, whole, expected) => {
    expect(percentOf(part, whole)).toBe(expected);
  });

  it('is 0 of nothing', () => {
    expect(percentOf(0, 0)).toBe(0);
  });

  it('does not lose precision on amounts beyond what a float holds exactly', () => {
    const whole = Number.MAX_SAFE_INTEGER;

    expect(percentOf(whole - 1, whole)).toBe(100);
    expect(percentOf(Math.floor(whole / 4), whole)).toBe(25);
  });
});

describe('buildSummary', () => {
  it('adds the categories up and orders them, biggest first', () => {
    const summary = buildSummary('2026-06', 'EUR', [
      { categoryId: A, totalMinor: 1000, count: 1 },
      { categoryId: null, totalMinor: 2000, count: 4 },
      { categoryId: B, totalMinor: 7000, count: 2 },
    ]);

    expect(summary).toEqual({
      month: '2026-06',
      currency: 'EUR',
      totalMinor: 10_000,
      count: 7,
      byCategory: [
        { categoryId: B, totalMinor: 7000, count: 2, pctOfTotal: 70 },
        { categoryId: null, totalMinor: 2000, count: 4, pctOfTotal: 20 },
        { categoryId: A, totalMinor: 1000, count: 1, pctOfTotal: 10 },
      ],
    });
  });

  it('is empty for a month without spending', () => {
    expect(buildSummary('2026-06', 'EUR', [])).toEqual({
      month: '2026-06',
      currency: 'EUR',
      totalMinor: 0,
      count: 0,
      byCategory: [],
    });
  });

  it('orders categories that came to the same by id, with none last', () => {
    const summary = buildSummary('2026-06', 'EUR', [
      { categoryId: null, totalMinor: 500, count: 1 },
      { categoryId: B, totalMinor: 500, count: 1 },
      { categoryId: A, totalMinor: 500, count: 1 },
    ]);

    expect(summary.byCategory.map(({ categoryId }) => categoryId)).toEqual([A, B, null]);
  });

  it('gives every category 0% when the amounts are all nothing', () => {
    const summary = buildSummary('2026-06', 'EUR', [{ categoryId: A, totalMinor: 0, count: 2 }]);

    expect(summary.byCategory).toEqual([{ categoryId: A, totalMinor: 0, count: 2, pctOfTotal: 0 }]);
    expect(summary.count).toBe(2);
  });

  it('does not change what it is given', () => {
    const rows = [
      { categoryId: A, totalMinor: 1, count: 1 },
      { categoryId: B, totalMinor: 2, count: 1 },
    ];

    buildSummary('2026-06', 'EUR', rows);

    expect(rows.map(({ categoryId }) => categoryId)).toEqual([A, B]);
  });
});
