import { type ReportSummary, reportSummarySchema, todayInTimeZone } from '@expenses/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createTestApi, type TestApi, type TestUser } from './support/api';
import { createCategory, createExpense } from './support/factories';

describe('reports', () => {
  let test: TestApi;
  let user: TestUser;

  beforeAll(async () => {
    test = await createTestApi({ redisDatabase: 8 });
  });

  beforeEach(async () => {
    await test.reset();
    user = await test.register();
  });

  afterAll(async () => {
    await test.close();
  });

  async function summary(query = '?month=2026-06', of: TestUser = user): Promise<ReportSummary> {
    const response = await of.get(`/reports/summary${query}`).expect(200);
    return reportSummarySchema.parse(response.body);
  }

  /** Adds up a month with a query of its own, which is what the report has to agree with. */
  async function sqlTotals(userId: string, first: string, last: string) {
    const { rows } = await test.database.pool.query<{ category_id: string | null; total: string; n: string }>(
      `SELECT category_id, SUM(amount_default_minor) AS total, COUNT(*) AS n
         FROM expenses
        WHERE user_id = $1 AND deleted_at IS NULL AND occurred_on BETWEEN $2 AND $3
        GROUP BY category_id
        ORDER BY total DESC, category_id NULLS LAST`,
      [userId, first, last],
    );
    return rows.map((row) => ({
      categoryId: row.category_id,
      totalMinor: Number(row.total),
      count: Number(row.n),
    }));
  }

  it('agrees with a SUM written by hand', async () => {
    const food = await createCategory(user, { name: 'Food' });
    const fun = await createCategory(user, { name: 'Fun' });
    const spending = [
      [food.id, 1250, '2026-06-02'],
      [food.id, 899, '2026-06-10'],
      [food.id, 5000, '2026-06-30'],
      [fun.id, 2500, '2026-06-15'],
      [fun.id, 1, '2026-06-01'],
      [null, 777, '2026-06-20'],
      [null, 333, '2026-06-21'],
    ] as const;
    for (const [categoryId, amountMinor, occurredOn] of spending) {
      await createExpense(user, { categoryId, amountMinor, occurredOn });
    }

    const report = await summary();

    const expected = await sqlTotals(user.id, '2026-06-01', '2026-06-30');
    expect(
      report.byCategory.map(({ categoryId, totalMinor, count }) => ({ categoryId, totalMinor, count })),
    ).toEqual(expected);
    expect(report.totalMinor).toBe(1250 + 899 + 5000 + 2500 + 1 + 777 + 333);
    expect(report.totalMinor).toBe(expected.reduce((sum, row) => sum + row.totalMinor, 0));
    expect(report.count).toBe(7);
    expect(report).toMatchObject({ month: '2026-06', currency: 'PEN' });
  });

  it('orders the categories biggest first and gives each its share', async () => {
    const food = await createCategory(user, { name: 'Food' });
    await createExpense(user, { categoryId: food.id, amountMinor: 7500, occurredOn: '2026-06-02' });
    await createExpense(user, { amountMinor: 2500, occurredOn: '2026-06-03' });

    const report = await summary();

    expect(report.byCategory).toEqual([
      { categoryId: food.id, totalMinor: 7500, count: 1, pctOfTotal: 75 },
      { categoryId: null, totalMinor: 2500, count: 1, pctOfTotal: 25 },
    ]);
  });

  it('leaves out deleted expenses', async () => {
    const kept = await createExpense(user, { amountMinor: 1000, occurredOn: '2026-06-05' });
    const gone = await createExpense(user, { amountMinor: 4000, occurredOn: '2026-06-06' });
    await user.delete(`/expenses/${gone.id}`).expect(204);

    const report = await summary();

    expect(report.totalMinor).toBe(1000);
    expect(report.count).toBe(1);
    expect(report.byCategory).toEqual([{ categoryId: null, totalMinor: 1000, count: 1, pctOfTotal: 100 }]);
    expect(kept.id).toBeDefined();
  });

  it('groups expenses without a category together', async () => {
    await createExpense(user, { amountMinor: 100, occurredOn: '2026-06-05' });
    await createExpense(user, { amountMinor: 200, occurredOn: '2026-06-06' });
    await createExpense(user, { categoryId: null, amountMinor: 300, occurredOn: '2026-06-07' });

    const report = await summary();

    expect(report.byCategory).toEqual([{ categoryId: null, totalMinor: 600, count: 3, pctOfTotal: 100 }]);
  });

  it('counts the first and last day of the month and nothing around them', async () => {
    for (const [occurredOn, amountMinor] of [
      ['2026-05-31', 1],
      ['2026-06-01', 10],
      ['2026-06-30', 100],
      ['2026-07-01', 1000],
    ] as const) {
      await createExpense(user, { occurredOn, amountMinor });
    }

    expect((await summary('?month=2026-06')).totalMinor).toBe(110);
    expect((await summary('?month=2026-05')).totalMinor).toBe(1);
    expect((await summary('?month=2026-07')).totalMinor).toBe(1000);
  });

  it('reads February in a leap year to its last day', async () => {
    await createExpense(user, { occurredOn: '2028-02-29', amountMinor: 5 });
    await createExpense(user, { occurredOn: '2028-03-01', amountMinor: 7 });

    expect((await summary('?month=2028-02')).totalMinor).toBe(5);
  });

  it('adds up the amounts in the default currency, not the ones that were entered', async () => {
    await createExpense(user, { amountMinor: 1000, currency: 'PEN', occurredOn: '2026-06-05' });
    await createExpense(user, {
      amountMinor: 1000,
      currency: 'USD',
      fxRate: '3.75',
      occurredOn: '2026-06-06',
    });

    const report = await summary();

    expect(report.totalMinor).toBe(1000 + 3750);
    const expected = await sqlTotals(user.id, '2026-06-01', '2026-06-30');
    expect(report.totalMinor).toBe(expected.reduce((sum, row) => sum + row.totalMinor, 0));
  });

  it('is empty for a month without spending', async () => {
    expect(await summary('?month=2026-01')).toEqual({
      month: '2026-01',
      currency: 'PEN',
      totalMinor: 0,
      count: 0,
      byCategory: [],
    });
  });

  it('reports the current month, in the user’s time zone, when none is asked for', async () => {
    const today = todayInTimeZone('America/Lima');
    await createExpense(user, { occurredOn: today, amountMinor: 321 });

    const report = await summary('');

    expect(report.month).toBe(today.slice(0, 7));
    expect(report.totalMinor).toBe(321);
  });

  it('keeps one user’s spending out of another’s report', async () => {
    const other = await test.register();
    await createExpense(user, { amountMinor: 1000, occurredOn: '2026-06-05' });
    await createExpense(other, { amountMinor: 99_999, occurredOn: '2026-06-05' });

    expect((await summary('?month=2026-06', user)).totalMinor).toBe(1000);
    expect((await summary('?month=2026-06', other)).totalMinor).toBe(99_999);
  });

  it('does not let a request name another user', async () => {
    const other = await test.register();
    await createExpense(other, { amountMinor: 99_999, occurredOn: '2026-06-05' });

    const response = await user.get(`/reports/summary?month=2026-06&userId=${other.id}`).expect(200);

    expect(reportSummarySchema.parse(response.body).totalMinor).toBe(0);
  });

  it.each(['?month=2026-13', '?month=2026-6', '?month=june', '?month='])('rejects %s', async (query) => {
    const response = await user.get(`/reports/summary${query}`).expect(422);

    expect(response.body).toMatchObject({ code: 'VALIDATION_FAILED' });
  });

  it('needs a signed-in user', async () => {
    const response = await test.api().get('/v1/reports/summary?month=2026-06').expect(401);

    expect(response.body).toMatchObject({ code: 'UNAUTHENTICATED' });
  });
});
