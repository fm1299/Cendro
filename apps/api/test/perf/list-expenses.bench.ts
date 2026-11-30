/**
 * NFR-PERF-1: listing stays under 300 ms at the 95th percentile for a user with 10,000 expenses. Run it with
 * `pnpm --filter @expenses/api bench`. It is not part of `test:int`, since timings depend on the machine.
 */
import { performance } from 'node:perf_hooks';

import { expenseSchema, pageSchema } from '@expenses/shared';
import { sql } from 'drizzle-orm';
import { v7 as uuidv7 } from 'uuid';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { categories, expenses, expenseTags, tags } from '../../src/infra/db/schema';
import { createTestApi, type TestApi, type TestUser } from '../support/api';

const OWN_EXPENSES = 10_000;
const OTHER_USERS = 4;
const OTHER_EXPENSES = 5000;
const SAMPLES = 40;
const WARM_UP = 5;
const BUDGET_MS = 300;

const MERCHANTS = [
  'Wong',
  'Metro',
  'Starbucks',
  'Uber',
  'Tambo',
  'Plaza Vea',
  'Netflix',
  'Shell',
  'Inkafarma',
];
const NOTES = ['weekly shop', 'with the team', 'airport', 'birthday present', null, null, null];

const pick = <T>(values: readonly T[], index: number): T => {
  const value = values[index % values.length];
  if (value === undefined) {
    throw new Error('Nothing to pick from');
  }
  return value;
};

describe('listing 10k expenses', () => {
  let test: TestApi;
  let user: TestUser;
  let categoryId = '';
  let tagId = '';
  let secondTagId = '';

  /** Spread over three years, with a third of them tagged. */
  async function seed(userId: string, count: number) {
    const { db } = test.database;
    const own = await db
      .select({ id: categories.id })
      .from(categories)
      .where(sql`${categories.userId} = ${userId}`);
    const ownTags = await db
      .insert(tags)
      .values(
        ['trip', 'work', 'family', 'refund'].map((name, index) => ({
          id: uuidv7(),
          userId,
          name,
          version: index + 1,
        })),
      )
      .returning({ id: tags.id });

    const rows = Array.from({ length: count }, (_, index) => {
      const merchant = pick(MERCHANTS, index * 7);
      const amountMinor = 100 + ((index * 7919) % 50_000);
      return {
        id: uuidv7(),
        userId,
        amountMinor,
        currency: 'PEN',
        fxRate: '1',
        fxSource: 'identity' as const,
        amountDefaultMinor: amountMinor,
        defaultCurrency: 'PEN',
        occurredOn: new Date(Date.UTC(2024, 0, 1 + (index % 1095))).toISOString().slice(0, 10),
        categoryId: index % 10 === 0 ? null : pick(own, index).id,
        merchant,
        merchantNormalized: merchant.toLowerCase(),
        note: pick(NOTES, index),
        source: 'manual' as const,
        fieldVersions: {},
        version: index + 100,
      };
    });
    for (let start = 0; start < rows.length; start += 1000) {
      const batch = rows.slice(start, start + 1000);
      await db.insert(expenses).values(batch);
      // Every third expense has a tag, and some of those a second one for the two-tag filter to find.
      const links = batch
        .filter((_, index) => index % 3 === 0)
        .flatMap((row, index) => {
          const own = index % 5 === 0 ? [pick(ownTags, 0), pick(ownTags, 1)] : [pick(ownTags, index)];
          return own.map((tag) => ({ expenseId: row.id, tagId: tag.id }));
        });
      await db.insert(expenseTags).values(links);
    }
    return { categoryId: pick(own, 0).id, tagId: pick(ownTags, 0).id, secondTagId: pick(ownTags, 1).id };
  }

  beforeAll(async () => {
    test = await createTestApi({ redisDatabase: 5 });
    await test.reset();
    user = await test.register();
    ({ categoryId, tagId, secondTagId } = await seed(user.id, OWN_EXPENSES));
    for (let index = 0; index < OTHER_USERS; index += 1) {
      await seed((await test.register()).id, OTHER_EXPENSES);
    }
    // The planner needs statistics, which autovacuum would otherwise gather in its own time.
    await test.database.db.execute(sql`ANALYZE`);
  }, 300_000);

  afterAll(async () => {
    await test.close();
  });

  async function page(query: string) {
    const response = await user.get(`/expenses?${query}`).expect(200);
    return pageSchema(expenseSchema).parse(response.body);
  }

  /** The cursor of a page far from the start. */
  async function deepCursor(query: string) {
    let cursor = '';
    for (let index = 0; index < 50; index += 1) {
      cursor = (await page(`${query}&limit=100${cursor ? `&cursor=${cursor}` : ''}`)).nextCursor ?? '';
    }
    return cursor;
  }

  it(`stays under ${BUDGET_MS} ms at the 95th percentile`, async () => {
    const queries: Record<string, string> = {
      'first page': '',
      '100 rows': 'limit=100',
      'page 51': `limit=100&cursor=${await deepCursor('sort=occurredOn')}`,
      'date range': 'from=2025-03-01&to=2025-03-31',
      category: `categoryId=${categoryId}`,
      tag: `tagId=${tagId}`,
      'amount range': 'minAmount=10000&maxAmount=20000',
      merchant: 'merchant=starb',
      'merchant, misspelt': 'merchant=starbuks',
      search: 'q=airport',
      'search, no match': 'q=nothing',
      'search, one letter': 'q=a',
      'two tags': `tagId=${tagId}&tagId=${secondTagId}`,
      'by amount': 'sort=amount',
      'by creation': 'sort=createdAt&order=asc',
      combined: `categoryId=${categoryId}&tagId=${tagId}&from=2025-01-01&merchant=wong`,
    };

    const results = [];
    for (const [name, query] of Object.entries(queries)) {
      // Forty requests of each would pass the limit of 300 a minute.
      await test.forgetRateLimits();
      const timings = [];
      for (let index = 0; index < SAMPLES + WARM_UP; index += 1) {
        const started = performance.now();
        await user.get(`/expenses?${query}`).expect(200);
        timings.push(performance.now() - started);
      }
      const sorted = timings.slice(WARM_UP).sort((a, b) => a - b);
      const at = (share: number) => Math.round(sorted[Math.ceil(share * sorted.length) - 1] ?? Infinity);
      results.push({ query: name, rows: (await page(query)).items.length, p50: at(0.5), p95: at(0.95) });
    }

    // eslint-disable-next-line no-console -- the timings are what the benchmark is for
    console.table(results);
    expect(results.filter((result) => result.p95 >= BUDGET_MS)).toEqual([]);
  }, 300_000);
});
