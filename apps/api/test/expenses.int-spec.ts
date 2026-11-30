import {
  type Category,
  categorySchema,
  type Expense,
  expenseSchema,
  pageSchema,
  problemDetailsSchema,
  type Tag,
  tagSchema,
} from '@expenses/shared';
import { eq } from 'drizzle-orm';
import { v7 as uuidv7 } from 'uuid';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { expenses, expenseTags, users, userSyncState } from '../src/infra/db/schema';
import { createTestApi, type TestApi, type TestUser } from './support/api';

describe('expenses', () => {
  let test: TestApi;
  let user: TestUser;

  beforeAll(async () => {
    test = await createTestApi({ redisDatabase: 4 });
  });

  beforeEach(async () => {
    await test.reset();
    user = await test.register();
  });

  afterAll(async () => {
    await test.close();
  });

  /** The user's default currency is PEN. */
  const body = (overrides: object = {}) => ({
    id: uuidv7(),
    amountMinor: 1000,
    currency: 'PEN',
    occurredOn: '2026-06-15',
    ...overrides,
  });

  async function create(overrides: object = {}, by: TestUser = user): Promise<Expense> {
    const response = await by.post('/expenses', body(overrides)).expect(201);
    return expenseSchema.parse(response.body);
  }

  async function read(id: string): Promise<Expense> {
    const response = await user.get(`/expenses/${id}`).expect(200);
    return expenseSchema.parse(response.body);
  }

  async function patch(expense: Expense, changes: object): Promise<Expense> {
    const response = await user
      .patch(`/expenses/${expense.id}`, { ...changes, expectedVersion: expense.version })
      .expect(200);
    return expenseSchema.parse(response.body);
  }

  async function list(query = '') {
    const response = await user.get(`/expenses?${query}`).expect(200);
    return pageSchema(expenseSchema).parse(response.body);
  }

  async function createTag(name: string, by: TestUser = user): Promise<Tag> {
    const response = await by.post('/tags', { id: uuidv7(), name }).expect(201);
    return tagSchema.parse(response.body);
  }

  async function createCategory(name: string, by: TestUser = user): Promise<Category> {
    const response = await by.post('/categories', { id: uuidv7(), name, color: '#123456' }).expect(201);
    return categorySchema.parse(response.body);
  }

  const lastVersion = async () => {
    const [state] = await test.database.db
      .select({ lastVersion: userSyncState.lastVersion })
      .from(userSyncState)
      .where(eq(userSyncState.userId, user.id));
    return state?.lastVersion ?? 0;
  };

  const storedRow = async (id: string) => {
    const [row] = await test.database.db.select().from(expenses).where(eq(expenses.id, id));
    if (!row) {
      throw new Error(`No expense ${id}`);
    }
    return row;
  };

  describe('create, read, update and delete', () => {
    it('creates an expense with its tags and category', async () => {
      const category = await createCategory('Coffee');
      const tags = [await createTag('trip'), await createTag('work')];
      const sent = body({
        categoryId: category.id,
        merchant: '  Café Olé #12 ',
        note: '',
        tagIds: tags.map((tag) => tag.id).reverse(),
      });
      const before = await lastVersion();

      const response = await user.post('/expenses', sent).expect(201);

      const expense = expenseSchema.parse(response.body);
      expect(expense).toMatchObject({
        id: sent.id,
        amountMinor: 1000,
        currency: 'PEN',
        fxRate: '1',
        fxSource: 'identity',
        amountDefaultMinor: 1000,
        defaultCurrency: 'PEN',
        categoryId: category.id,
        merchant: 'Café Olé #12',
        note: null,
        tagIds: tags.map((tag) => tag.id).sort(),
        receiptIds: [],
        source: 'manual',
        recurringRuleId: null,
        version: before + 1,
        deletedAt: null,
      });
      expect(await read(expense.id)).toEqual(expense);
      const row = await storedRow(expense.id);
      expect(row.merchantNormalized).toBe('cafe ole');
      expect(row.fieldVersions).toMatchObject({ amountMinor: before + 1, tagIds: before + 1 });
    });

    it('converts a foreign amount at the rate given', async () => {
      const expense = await create({ amountMinor: 450, currency: 'USD', fxRate: '3.750' });

      expect(expense).toMatchObject({
        fxRate: '3.75',
        fxSource: 'manual',
        amountDefaultMinor: 1688,
        defaultCurrency: 'PEN',
      });
    });

    it.each([
      ['a foreign currency without a rate', { currency: 'USD' }, 'FX_RATE_UNAVAILABLE', undefined],
      ['a rate for the default currency', { fxRate: '2' }, 'VALIDATION_FAILED', 'fxRate'],
      ['an unknown category', { categoryId: uuidv7() }, 'VALIDATION_FAILED', 'categoryId'],
      ['an unknown tag', { tagIds: [uuidv7()] }, 'VALIDATION_FAILED', 'tagIds'],
      ['a receipt', { receiptId: uuidv7() }, 'VALIDATION_FAILED', 'receiptId'],
      ['a suggestion', { suggestionId: uuidv7() }, 'VALIDATION_FAILED', 'suggestionId'],
      ['a fraction of a minor unit', { amountMinor: 4.5 }, 'VALIDATION_FAILED', 'amountMinor'],
    ])('refuses %s and stores nothing', async (_name, change, code, path) => {
      const before = await lastVersion();

      const response = await user.post('/expenses', body(change));

      expect(response.status).toBe(422);
      const problem = problemDetailsSchema.parse(response.body);
      expect(problem.code).toBe(code);
      expect(problem.errors?.[0]?.path).toBe(path);
      expect(await lastVersion()).toBe(before);
      expect((await list()).items).toEqual([]);
    });

    it('refuses another user’s category and tags', async () => {
      const other = await test.register();
      const category = await createCategory('Theirs', other);
      const tag = await createTag('theirs', other);
      const mine = await create();

      for (const change of [{ categoryId: category.id }, { tagIds: [tag.id] }]) {
        await user.post('/expenses', body(change)).expect(422);
        await user.patch(`/expenses/${mine.id}`, { ...change, expectedVersion: mine.version }).expect(422);
      }
      expect(await test.database.db.select().from(expenseTags)).toEqual([]);
    });

    it('refuses to give an expense an archived category', async () => {
      const category = await createCategory('Old');
      await user.post(`/categories/${category.id}/archive`).expect(200);
      const expense = await create();

      const created = await user.post('/expenses', body({ categoryId: category.id }));
      const updated = await user.patch(`/expenses/${expense.id}`, {
        categoryId: category.id,
        expectedVersion: expense.version,
      });

      for (const response of [created, updated]) {
        expect(response.status).toBe(422);
        expect(response.body).toMatchObject({ errors: [{ path: 'categoryId', code: 'archived_category' }] });
      }
    });

    it('lets an expense keep its category after it is archived', async () => {
      const category = await createCategory('Old');
      const sent = body({ categoryId: category.id });
      const expense = expenseSchema.parse((await user.post('/expenses', sent).expect(201)).body);
      await user.post(`/categories/${category.id}/archive`).expect(200);

      const updated = await patch(expense, { categoryId: category.id, note: 'still here' });

      expect(updated).toMatchObject({ categoryId: category.id, note: 'still here' });
      const moved = await patch(updated, { categoryId: null });
      await user
        .patch(`/expenses/${expense.id}`, { categoryId: category.id, expectedVersion: moved.version })
        .expect(422);
    });

    it('refuses a receipt or a suggestion on an update', async () => {
      const expense = await create();

      for (const field of ['receiptId', 'suggestionId']) {
        const response = await user.patch(`/expenses/${expense.id}`, {
          [field]: uuidv7(),
          expectedVersion: expense.version,
        });

        expect(response.status).toBe(422);
        expect(response.body).toMatchObject({ errors: [{ path: field }] });
      }
    });

    it('changes only what is sent, stamping those fields', async () => {
      const tag = await createTag('trip');
      const expense = await create({ merchant: 'Wong', note: 'milk' });

      const updated = await patch(expense, { note: null, tagIds: [tag.id], merchant: 'Wong' });

      expect(updated).toMatchObject({ merchant: 'Wong', note: null, tagIds: [tag.id], amountMinor: 1000 });
      expect(updated.version).toBeGreaterThan(expense.version);
      expect((await storedRow(expense.id)).fieldVersions).toMatchObject({
        note: updated.version,
        tagIds: updated.version,
        merchant: expense.version,
        amountMinor: expense.version,
      });
      expect(await read(expense.id)).toEqual(updated);
    });

    it('renormalizes a changed merchant and removes tags', async () => {
      const tag = await createTag('trip');
      const expense = await create({ merchant: 'Wong', tagIds: [tag.id] });

      const updated = await patch(expense, { merchant: 'Metro Store 12', tagIds: [] });

      expect(updated.tagIds).toEqual([]);
      expect((await storedRow(expense.id)).merchantNormalized).toBe('metro');
    });

    it.each([
      {},
      { amountMinor: 450 },
      { currency: 'USD', fxRate: '3.7500' },
      { merchant: ' Wong ', tagIds: [] },
    ])('writes nothing for %j, which changes nothing', async (changes) => {
      const expense = await create({ amountMinor: 450, currency: 'USD', fxRate: '3.75', merchant: 'Wong' });

      const result = await patch(expense, changes);

      expect(result).toEqual(expense);
      expect(await lastVersion()).toBe(expense.version);
    });

    it('keeps a manual rate when only the amount changes', async () => {
      const expense = await create({ amountMinor: 450, currency: 'USD', fxRate: '3.75' });

      const updated = await patch(expense, { amountMinor: 1000 });

      expect(updated).toMatchObject({ fxRate: '3.75', fxSource: 'manual', amountDefaultMinor: 3750 });
    });

    it('converts again when the currency or the rate changes', async () => {
      const expense = await create({ amountMinor: 450, currency: 'USD', fxRate: '3.75' });

      const withoutRate = await user.patch(`/expenses/${expense.id}`, {
        currency: 'EUR',
        expectedVersion: expense.version,
      });
      const euros = await patch(expense, { currency: 'EUR', fxRate: '4' });
      const local = await patch(euros, { currency: 'PEN' });

      expect(withoutRate.status).toBe(422);
      expect(withoutRate.body).toMatchObject({ code: 'FX_RATE_UNAVAILABLE' });
      expect(euros).toMatchObject({ fxRate: '4', amountDefaultMinor: 1800 });
      expect(local).toMatchObject({ fxRate: '1', fxSource: 'identity', amountDefaultMinor: 450 });
    });

    describe('after the default currency changes', () => {
      const switchDefault = (defaultCurrency: string) =>
        test.database.db.update(users).set({ defaultCurrency }).where(eq(users.id, user.id));

      it('keeps the conversion of an edit that leaves the money alone', async () => {
        const expense = await create();
        await switchDefault('USD');

        const updated = await patch(expense, { note: 'later' });

        expect(updated).toMatchObject({ defaultCurrency: 'PEN', amountDefaultMinor: 1000 });
      });

      it('changes an amount without needing a rate, in the currency it was converted into', async () => {
        const local = await create();
        const foreign = await create({ amountMinor: 450, currency: 'USD', fxRate: '3.75' });
        await switchDefault('EUR');

        expect(await patch(local, { amountMinor: 2000 })).toMatchObject({
          fxRate: '1',
          fxSource: 'identity',
          amountDefaultMinor: 2000,
          defaultCurrency: 'PEN',
        });
        // Sending the same rate back, as a form might, is not a new rate for the new default.
        expect(await patch(foreign, { amountMinor: 1000, fxRate: '3.750' })).toMatchObject({
          fxRate: '3.75',
          amountDefaultMinor: 3750,
          defaultCurrency: 'PEN',
        });
      });

      it('converts into the new default when the rate or the currency changes', async () => {
        const rerated = await create({ amountMinor: 450, currency: 'USD', fxRate: '3.75' });
        const moved = await create();
        await switchDefault('EUR');

        expect(await patch(rerated, { fxRate: '0.9' })).toMatchObject({
          amountDefaultMinor: 405,
          defaultCurrency: 'EUR',
        });
        expect(await patch(moved, { currency: 'EUR' })).toMatchObject({
          fxSource: 'identity',
          amountDefaultMinor: 1000,
          defaultCurrency: 'EUR',
        });
        const response = await user.patch(`/expenses/${moved.id}`, {
          currency: 'USD',
          expectedVersion: (await read(moved.id)).version,
        });
        expect(response.body).toMatchObject({ code: 'FX_RATE_UNAVAILABLE' });
      });
    });

    it('refuses a stale version and returns the current expense', async () => {
      const tag = await createTag('trip');
      const expense = await create({ tagIds: [tag.id] });
      const current = await patch(expense, { note: 'first' });

      const response = await user.patch(`/expenses/${expense.id}`, {
        note: 'second',
        expectedVersion: expense.version,
      });

      expect(response.status).toBe(409);
      expect(response.body).toMatchObject({ code: 'VERSION_CONFLICT', details: { current } });
      expect((await read(expense.id)).note).toBe('first');
    });

    it('lets only one of two simultaneous edits of a version through', async () => {
      const expense = await create();
      const edit = (note: string) =>
        user.patch(`/expenses/${expense.id}`, { note, expectedVersion: expense.version });

      const responses = await Promise.all(['a', 'b', 'c', 'd'].map(edit));

      expect(responses.map((response) => response.status).sort()).toEqual([200, 409, 409, 409]);
    });

    it('soft-deletes, hiding the row, and can be repeated', async () => {
      const expense = await create();
      const kept = await create();

      await user.delete(`/expenses/${expense.id}`).expect(204);
      const version = await lastVersion();
      await user.delete(`/expenses/${expense.id}`).expect(204);

      expect((await list()).items).toEqual([kept]);
      await user.get(`/expenses/${expense.id}`).expect(404);
      await user.patch(`/expenses/${expense.id}`, { expectedVersion: version }).expect(404);
      const row = await storedRow(expense.id);
      expect(row.deletedAt).not.toBeNull();
      expect(row.version).toBe(version);
      expect(await lastVersion()).toBe(version);
    });

    it('leaves a deleted tag out, without losing the link', async () => {
      const [trip, work] = [await createTag('trip'), await createTag('work')];
      const expense = await create({ tagIds: [trip.id, work.id] });

      await user.delete(`/tags/${trip.id}`).expect(204);

      expect((await read(expense.id)).tagIds).toEqual([work.id]);
      expect((await list()).items[0]?.tagIds).toEqual([work.id]);
      expect((await list(`tagId=${trip.id}`)).items).toEqual([]);
      expect(await test.database.db.select().from(expenseTags)).toHaveLength(2);
      // An unrelated edit keeps the link too.
      await patch(await read(expense.id), { note: 'x' });
      expect(await test.database.db.select().from(expenseTags)).toHaveLength(2);
    });

    it('answers unknown and other users’ expenses with 404', async () => {
      const other = await test.register();
      const theirs = await create({}, other);

      for (const id of [theirs.id, uuidv7(), 'not-an-id']) {
        await user.get(`/expenses/${id}`).expect(404);
        await user.patch(`/expenses/${id}`, { note: 'x', expectedVersion: theirs.version }).expect(404);
        await user.delete(`/expenses/${id}`).expect(404);
      }
      expect((await list()).items).toEqual([]);
      await other.get(`/expenses/${theirs.id}`).expect(200, theirs);
    });

    it('needs an access token', async () => {
      await test.api().get('/v1/expenses').expect(401);
    });
  });

  describe('replaying a create', () => {
    it('answers the same request with 200 and writes nothing', async () => {
      const tag = await createTag('trip');
      const sent = body({ amountMinor: 450, currency: 'USD', fxRate: '3.7500', tagIds: [tag.id] });
      const first = await user.post('/expenses', sent).expect(201);
      const version = await lastVersion();

      const replay = await user.post('/expenses', { ...sent, id: sent.id.toUpperCase() });

      expect(replay.status).toBe(200);
      expect(replay.body).toEqual(first.body);
      expect(await lastVersion()).toBe(version);
    });

    it('still succeeds after the tag was deleted and the default currency changed', async () => {
      const tag = await createTag('trip');
      const sent = body({ tagIds: [tag.id] });
      await user.post('/expenses', sent).expect(201);
      await user.delete(`/tags/${tag.id}`).expect(204);
      await test.database.db.update(users).set({ defaultCurrency: 'USD' }).where(eq(users.id, user.id));

      await user.post('/expenses', sent).expect(200);
    });

    it('still succeeds after the category was archived', async () => {
      const category = await createCategory('Old');
      const sent = body({ categoryId: category.id });
      await user.post('/expenses', sent).expect(201);
      await user.post(`/categories/${category.id}/archive`).expect(200);

      await user.post('/expenses', sent).expect(200);
    });

    it('answers a different request for the id with ID_CONFLICT', async () => {
      const sent = body();
      await user.post('/expenses', sent).expect(201);

      const response = await user.post('/expenses', { ...sent, amountMinor: 999 });

      expect(response.status).toBe(409);
      expect(response.body).toMatchObject({ code: 'ID_CONFLICT' });
      expect((await read(sent.id)).amountMinor).toBe(1000);
    });

    it('answers another user’s id with ID_CONFLICT', async () => {
      const other = await test.register();
      const theirs = await create({}, other);

      const response = await user.post('/expenses', body({ id: theirs.id }));

      expect(response.status).toBe(409);
      expect(response.body).toMatchObject({ code: 'ID_CONFLICT' });
    });

    it('creates one expense from simultaneous copies', async () => {
      const sent = body();

      const responses = await Promise.all([1, 2, 3, 4].map(() => user.post('/expenses', sent)));

      expect(responses.map((response) => response.status).sort()).toEqual([200, 200, 200, 201]);
      expect((await list()).items).toHaveLength(1);
    });
  });

  describe('filters and search', () => {
    let food: Category;
    let trip: Tag;
    let work: Tag;
    let coffee: Expense;
    let taxi: Expense;
    let groceries: Expense;
    let hotel: Expense;

    beforeEach(async () => {
      food = await createCategory('Food');
      trip = await createTag('trip');
      work = await createTag('work');
      coffee = await create({
        occurredOn: '2026-03-01',
        amountMinor: 900,
        merchant: 'Starbucks Store 042',
        note: 'flat white with the team',
        categoryId: food.id,
        tagIds: [work.id],
      });
      taxi = await create({
        occurredOn: '2026-03-15',
        amountMinor: 2500,
        merchant: 'Uber',
        note: 'airport',
        tagIds: [trip.id, work.id],
      });
      groceries = await create({
        occurredOn: '2026-04-01',
        amountMinor: 8000,
        merchant: 'Wong',
        categoryId: food.id,
      });
      // 100 USD at 3.75 is 375.00 PEN, which is what amount filters compare.
      hotel = await create({
        occurredOn: '2026-04-20',
        amountMinor: 10_000,
        currency: 'USD',
        fxRate: '3.75',
        merchant: 'Hotel Bolívar',
        note: 'Two nights in Lima',
        tagIds: [trip.id],
      });
    });

    const ids = async (query: string) => (await list(query)).items.map((expense) => expense.id);

    const cases: [string, () => string, () => Expense[]][] = [
      ['no filter', () => '', () => [hotel, groceries, taxi, coffee]],
      ['from', () => 'from=2026-03-15', () => [hotel, groceries, taxi]],
      ['to', () => 'to=2026-03-15', () => [taxi, coffee]],
      ['a date range', () => 'from=2026-03-02&to=2026-04-01', () => [groceries, taxi]],
      ['a category', () => `categoryId=${food.id}`, () => [groceries, coffee]],
      ['uncategorized', () => 'categoryId=none', () => [hotel, taxi]],
      [
        'several categories',
        () => `categoryId=none&categoryId=${food.id}`,
        () => [hotel, groceries, taxi, coffee],
      ],
      ['an unused category', () => `categoryId=${uuidv7()}`, () => []],
      ['a tag', () => `tagId=${trip.id}`, () => [hotel, taxi]],
      ['all of several tags', () => `tagId=${trip.id}&tagId=${work.id}`, () => [taxi]],
      ['a tag given twice', () => `tagId=${trip.id}&tagId=${trip.id}`, () => [hotel, taxi]],
      ['a tag and an unknown one', () => `tagId=${trip.id}&tagId=${uuidv7()}`, () => []],
      ['a minimum amount', () => 'minAmount=8000', () => [hotel, groceries]],
      ['a maximum amount', () => 'maxAmount=2500', () => [taxi, coffee]],
      ['an amount range', () => 'minAmount=2500&maxAmount=37499', () => [groceries, taxi]],
      ['the start of a merchant', () => 'merchant=STARB', () => [coffee]],
      ['a merchant with its store number', () => 'merchant=Starbucks%20%23999', () => [coffee]],
      ['a misspelt merchant', () => 'merchant=starbuks', () => [coffee]],
      ['a merchant without its accent', () => 'merchant=hotel%20bolivar', () => [hotel]],
      ['a merchant of punctuation only', () => 'merchant=%25%25', () => []],
      ['a word in the note', () => 'q=airport', () => [taxi]],
      ['a word in the merchant', () => 'q=wong', () => [groceries]],
      ['words from merchant and note', () => 'q=hotel%20lima', () => [hotel]],
      ['the start of a word', () => 'q=air', () => [taxi]],
      ['the start of a merchant name', () => 'q=starb', () => [coffee]],
      ['the starts of several words', () => 'q=fla%20wh', () => [coffee]],
      ['one letter, matching any word it starts', () => 'q=w', () => [groceries, coffee]],
      ['the middle of a word', () => 'q=irport', () => []],
      ['words that are not all there', () => 'q=airport%20lima', () => []],
      ['an accented word', () => 'q=bol%C3%ADv', () => [hotel]],
      ['operators typed as text', () => 'q=-airport', () => [taxi]],
      ['quotes and backslashes', () => 'q=%27air%5C%22', () => [taxi]],
      ['search syntax that means nothing', () => 'q=%26%7C!%28%29%3A*', () => []],
      ['filters together', () => `tagId=${trip.id}&from=2026-04-01&q=lima`, () => [hotel]],
    ];

    it.each(cases)('finds by %s', async (_name, query, expected) => {
      expect(await ids(query())).toEqual(expected().map((expense) => expense.id));
    });

    it.each([
      ['occurredOn', 'asc', () => [coffee, taxi, groceries, hotel]],
      ['amount', 'asc', () => [coffee, taxi, groceries, hotel]],
      ['amount', 'desc', () => [hotel, groceries, taxi, coffee]],
      ['createdAt', 'asc', () => [coffee, taxi, groceries, hotel]],
      ['createdAt', 'desc', () => [hotel, groceries, taxi, coffee]],
    ])('sorts by %s %s', async (sort, order, expected) => {
      expect(await ids(`sort=${sort}&order=${order}`)).toEqual(expected().map((expense) => expense.id));
    });

    it.each([
      'from=2026-13-01',
      'categoryId=nope',
      'minAmount=',
      'sort=merchant',
      'limit=101',
      `q=${'a'.repeat(201)}`,
    ])('rejects the query %s', async (query) => {
      const response = await user.get(`/expenses?${query}`);

      expect(response.status).toBe(422);
      expect(response.body).toMatchObject({ code: 'VALIDATION_FAILED' });
    });

    it('never returns another user’s rows, even when filtering by their ids', async () => {
      const other = await test.register();
      const theirTag = await createTag('trip', other);
      const theirCategory = await createCategory('Food', other);
      await create({ tagIds: [theirTag.id], categoryId: theirCategory.id, merchant: 'Uber' }, other);

      expect(await ids(`tagId=${theirTag.id}`)).toEqual([]);
      expect(await ids(`categoryId=${theirCategory.id}`)).toEqual([]);
      expect(await ids('merchant=uber')).toEqual([taxi.id]);
      expect(await ids('q=uber')).toEqual([taxi.id]);
    });
  });

  describe('pagination', () => {
    /** Follows `nextCursor` to the end, calling `between` after the first page. */
    async function walk(query: string, between?: () => Promise<unknown>) {
      const seen: Expense[] = [];
      let cursor: string | null = null;
      do {
        const page: Awaited<ReturnType<typeof list>> = await list(
          `${query}${cursor ? `&cursor=${cursor}` : ''}`,
        );
        seen.push(...page.items);
        if (seen.length === page.items.length) {
          await between?.();
        }
        cursor = page.nextCursor;
      } while (cursor);
      return seen;
    }

    /** Several share each date and amount, so that ids have to break the ties. */
    async function createMany(count: number) {
      const made = [];
      for (let index = 0; index < count; index += 1) {
        made.push(
          await create({
            occurredOn: `2026-05-${String(1 + (index % 3)).padStart(2, '0')}`,
            amountMinor: 100 * (1 + (index % 2)),
          }),
        );
      }
      return made;
    }

    it.each(['occurredOn', 'amount', 'createdAt'])(
      'visits every row once, in order, sorting by %s either way',
      async (sort) => {
        await createMany(11);

        for (const order of ['asc', 'desc']) {
          const whole = (await list(`sort=${sort}&order=${order}&limit=100`)).items;

          const paged = await walk(`sort=${sort}&order=${order}&limit=3`);

          expect(paged).toEqual(whole);
          expect(new Set(paged.map((expense) => expense.id)).size).toBe(11);
        }
      },
    );

    it('stays stable while rows are inserted between pages', async () => {
      const made = await createMany(9);

      const seen = await walk('limit=3', async () => {
        // One that sorts before the page just read, and one that sorts after it.
        await create({ occurredOn: '2026-06-01' });
        await create({ occurredOn: '2026-04-01' });
      });

      const seenIds = seen.map((expense) => expense.id);
      expect(new Set(seenIds).size).toBe(seenIds.length);
      expect(made.filter((expense) => !seenIds.includes(expense.id))).toEqual([]);
      // The later one was still ahead of the cursor.
      expect(seen).toHaveLength(10);
    });

    it('ends with a null cursor, also when the last page is full', async () => {
      await createMany(4);

      const first = await list('limit=2');
      const second = await list(`limit=2&cursor=${first.nextCursor ?? ''}`);

      expect(first.nextCursor).not.toBeNull();
      expect(second.items).toHaveLength(2);
      expect(second.nextCursor).toBeNull();
    });

    it('accepts a cursor with the same filters in another order, and another limit', async () => {
      const [a, b] = [await createTag('a'), await createTag('b')];
      for (let index = 0; index < 3; index += 1) {
        await create({ tagIds: [a.id, b.id] });
      }
      const first = await list(`tagId=${a.id}&tagId=${b.id}&limit=1`);

      const next = await list(`limit=5&tagId=${b.id}&tagId=${a.id}&cursor=${first.nextCursor ?? ''}`);

      expect(next.items).toHaveLength(2);
    });

    it.each([
      ['other filters', 'limit=2&from=2026-01-01'],
      ['another sort', 'limit=2&sort=amount'],
      ['another order', 'limit=2&order=asc'],
    ])('rejects a cursor reused with %s', async (_name, query) => {
      await createMany(3);
      const { nextCursor } = await list('limit=2');

      const response = await user.get(`/expenses?${query}&cursor=${nextCursor ?? ''}`);

      expect(response.status).toBe(422);
      expect(response.body).toMatchObject({ code: 'VALIDATION_FAILED', errors: [{ path: 'cursor' }] });
    });

    it('rejects a made-up cursor', async () => {
      const response = await user.get('/expenses?cursor=bm9wZQ');

      expect(response.status).toBe(422);
    });
  });
});
