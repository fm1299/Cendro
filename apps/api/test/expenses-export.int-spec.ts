import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createTestApi, type TestApi, type TestUser } from './support/api';
import { createCategory, createExpense, createTag } from './support/factories';

/** The byte order mark that opens a CSV file, written out so that it can be seen. */
const BOM = String.fromCharCode(0xfeff);

const HEADER =
  'id,date,amount,currency,amount_in_default_currency,default_currency,fx_rate,category,merchant,note,tags,source';

describe('expense export', () => {
  let test: TestApi;
  let user: TestUser;

  beforeAll(async () => {
    test = await createTestApi({ redisDatabase: 9 });
  });

  beforeEach(async () => {
    await test.reset();
    user = await test.register();
  });

  afterAll(async () => {
    await test.close();
  });

  async function exportCsv(query = '', of: TestUser = user) {
    const response = await of.get(`/expenses/export.csv${query}`).buffer(true).expect(200);
    return { response, text: response.text };
  }

  /** The lines of a file, without the byte order mark and the header. */
  const rowsOf = (text: string) => text.replace(BOM, '').split('\r\n').slice(1, -1);

  it('is a CSV file the browser saves, which nothing keeps a copy of', async () => {
    const { response, text } = await exportCsv();

    expect(response.headers['content-type']).toBe('text/csv; charset=utf-8');
    expect(response.headers['content-disposition']).toBe('attachment; filename="expenses.csv"');
    expect(response.headers['cache-control']).toBe('no-store');
    expect(text).toBe(`${BOM}${HEADER}\r\n`);
  });

  it('has a row for each expense, with names and decimal amounts, in the order of the list', async () => {
    const food = await createCategory(user, { name: 'Food' });
    const trip = await createTag(user, { name: 'trip' });
    const work = await createTag(user, { name: 'work' });
    const first = await createExpense(user, {
      amountMinor: 450,
      occurredOn: '2026-06-14',
      merchant: 'Cafe',
      categoryId: food.id,
      tagIds: [trip.id, work.id],
      note: 'Breakfast',
    });
    const second = await createExpense(user, {
      amountMinor: 1000,
      currency: 'USD',
      fxRate: '3.75',
      occurredOn: '2026-06-15',
    });

    const { text } = await exportCsv();

    const rows = rowsOf(text);
    expect(rows).toHaveLength(2);
    // The newest first, like the list.
    expect(rows[0]).toBe(`${second.id},2026-06-15,10.00,USD,37.50,PEN,3.75,,,,,manual`);
    expect(rows[1]).toMatch(
      new RegExp(
        `^${first.id},2026-06-14,4\\.50,PEN,4\\.50,PEN,1,Food,Cafe,Breakfast,(trip; work|work; trip),manual$`,
      ),
    );
  });

  it('keeps what a user typed from becoming a formula in a spreadsheet', async () => {
    await createExpense(user, { merchant: '=SUM(A1)', note: '@cmd', occurredOn: '2026-06-15' });
    await createExpense(user, { merchant: '-2+3', note: '+1', occurredOn: '2026-06-14' });

    const { text } = await exportCsv();

    const [one, two] = rowsOf(text);
    expect(one).toContain(",'=SUM(A1),'@cmd,");
    expect(two).toContain(",'-2+3,'+1,");
  });

  it('quotes commas, quotes and line breaks', async () => {
    await createExpense(user, { merchant: 'Smith, "Joe" & Co', note: 'one\ntwo' });

    const { text } = await exportCsv();

    expect(text).toContain(',"Smith, ""Joe"" & Co","one\ntwo",');
  });

  it('keeps accents and other scripts', async () => {
    await createExpense(user, { merchant: 'Café Müller 珈琲' });

    const { text } = await exportCsv();

    expect(text).toContain(',Café Müller 珈琲,');
  });

  describe('with filters', () => {
    it('writes only what the list would show for them', async () => {
      const food = await createCategory(user, { name: 'Food' });
      await createExpense(user, { occurredOn: '2026-05-31', merchant: 'May', categoryId: food.id });
      await createExpense(user, { occurredOn: '2026-06-05', merchant: 'June food', categoryId: food.id });
      await createExpense(user, { occurredOn: '2026-06-06', merchant: 'June other' });
      await createExpense(user, { occurredOn: '2026-07-01', merchant: 'July', categoryId: food.id });

      const byDate = rowsOf((await exportCsv('?from=2026-06-01&to=2026-06-30')).text);
      const byCategory = rowsOf((await exportCsv(`?categoryId=${food.id}`)).text);
      const byBoth = rowsOf((await exportCsv(`?categoryId=${food.id}&from=2026-06-01&to=2026-06-30`)).text);
      const uncategorized = rowsOf((await exportCsv('?categoryId=none')).text);

      expect(byDate.map((row) => /June \w+/.exec(row)?.[0])).toEqual(['June other', 'June food']);
      expect(byCategory).toHaveLength(3);
      expect(byBoth).toHaveLength(1);
      expect(byBoth[0]).toContain('June food');
      expect(uncategorized).toHaveLength(1);
      expect(uncategorized[0]).toContain('June other');
    });

    it('follows the order that was asked for', async () => {
      await createExpense(user, { amountMinor: 300, merchant: 'Three' });
      await createExpense(user, { amountMinor: 100, merchant: 'One' });
      await createExpense(user, { amountMinor: 200, merchant: 'Two' });

      const { text } = await exportCsv('?sort=amount&order=asc');

      expect(rowsOf(text).map((row) => /(One|Two|Three)/.exec(row)?.[0])).toEqual(['One', 'Two', 'Three']);
    });

    it('searches the way the list does', async () => {
      await createExpense(user, { merchant: 'Starbucks' });
      await createExpense(user, { merchant: 'Metro' });

      const { text } = await exportCsv('?q=star');

      expect(rowsOf(text)).toHaveLength(1);
      expect(text).toContain('Starbucks');
    });

    it.each(['?from=yesterday', '?minAmount=-1', '?sort=color', '?categoryId=nope'])(
      'refuses %s with an error rather than a file',
      async (query) => {
        const response = await user.get(`/expenses/export.csv${query}`).expect(422);

        expect(response.headers['content-type']).toContain('application/problem+json');
        expect(response.body).toMatchObject({ code: 'VALIDATION_FAILED' });
      },
    );
  });

  it('leaves out deleted expenses', async () => {
    const kept = await createExpense(user, { merchant: 'Kept' });
    const gone = await createExpense(user, { merchant: 'Gone' });
    await user.delete(`/expenses/${gone.id}`).expect(204);

    const { text } = await exportCsv();

    expect(rowsOf(text)).toHaveLength(1);
    expect(text).toContain(kept.id);
    expect(text).not.toContain(gone.id);
  });

  it('never has another user’s expenses, whatever the filters say', async () => {
    const other = await test.register();
    const theirs = await createExpense(other, { merchant: 'Secret' });
    await createExpense(user, { merchant: 'Mine' });

    const plain = (await exportCsv()).text;
    const asked = (await exportCsv(`?userId=${other.id}&q=secret`)).text;

    expect(plain).not.toContain(theirs.id);
    expect(plain).not.toContain('Secret');
    expect(rowsOf(asked)).toHaveLength(0);
    expect(rowsOf((await exportCsv('', other)).text)).toHaveLength(1);
  });

  it('needs a signed-in user', async () => {
    const response = await test.api().get('/v1/expenses/export.csv').expect(401);

    expect(response.body).toMatchObject({ code: 'UNAUTHENTICATED' });
  });

  it('is not mistaken for the expense with the id export.csv', async () => {
    const response = await user.get('/expenses/export.csv').expect(200);

    expect(response.headers['content-type']).toContain('text/csv');
  });

  it('streams 10,000 rows, a page at a time, without knowing the size first', async () => {
    await test.database.pool.query(
      `INSERT INTO expenses (id, user_id, amount_minor, currency, fx_rate, fx_source, amount_default_minor,
                             default_currency, occurred_on, merchant, merchant_normalized, source, field_versions,
                             version)
       SELECT gen_random_uuid(), $1, 100 + n, 'PEN', 1, 'identity', 100 + n, 'PEN',
              DATE '2024-01-01' + (n % 1000), 'Shop ' || n, 'shop ' || n, 'manual', '{}'::jsonb, n
         FROM generate_series(1, 10000) AS n`,
      [user.id],
    );

    const { response, text } = await exportCsv();

    expect(rowsOf(text)).toHaveLength(10_000);
    // No length is sent, because there is none until the last page has been read.
    expect(response.headers['transfer-encoding']).toBe('chunked');
    expect(response.headers['content-length']).toBeUndefined();
    expect(new Set(rowsOf(text).map((row) => row.split(',')[0])).size).toBe(10_000);
  }, 60_000);
});
