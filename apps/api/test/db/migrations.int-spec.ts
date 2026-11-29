import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { eq, sql } from 'drizzle-orm';
import { generateDrizzleJson, generateMigration } from 'drizzle-kit/api';
import { v7 as uuidv7 } from 'uuid';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { runMigrations } from '../../src/infra/db/migrator';
import * as schema from '../../src/infra/db/schema';
import {
  categories,
  expenses,
  expenseTags,
  refreshTokens,
  tags,
  users,
  userSyncState,
} from '../../src/infra/db/schema';
import { createTestDatabase, insertUser, type TestDatabase } from '../support/test-db';

const TABLES = [
  'categories',
  'default_categories',
  'expense_tags',
  'expenses',
  'password_reset_tokens',
  'refresh_tokens',
  'tags',
  'user_sync_state',
  'users',
];

let database: TestDatabase;

async function column(query: string): Promise<unknown[]> {
  const { rows } = await database.pool.query<Record<string, unknown>>(query);
  return rows.map((row) => Object.values(row)[0]);
}

const tableNames = () =>
  column(`SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`);

const appliedMigrations = () => column('SELECT hash FROM drizzle.__drizzle_migrations');

let tablesBefore: unknown[];

beforeAll(async () => {
  database = await createTestDatabase({ empty: true });
  tablesBefore = await tableNames();
  await runMigrations(database.url);
});

afterAll(async () => {
  await database.close();
});

describe('migrations', () => {
  it('build the schema in an empty database', async () => {
    expect(tablesBefore).toEqual([]);
    expect(await tableNames()).toEqual(TABLES);
    expect(await column('SELECT extname FROM pg_extension')).toEqual(
      expect.arrayContaining(['citext', 'pg_trgm']),
    );
  });

  it('do nothing when run again', async () => {
    const before = await appliedMigrations();

    await runMigrations(database.url);

    expect(before.length).toBeGreaterThan(0);
    expect(await appliedMigrations()).toEqual(before);
  });

  it('are up to date with the schema files', async () => {
    const meta = join(__dirname, '../../src/infra/db/migrations/meta');
    const read = (file: string) => JSON.parse(readFileSync(join(meta, file), 'utf8')) as unknown;
    const journal = read('_journal.json') as { entries: { idx: number }[] };
    const latest = String(journal.entries.at(-1)?.idx).padStart(4, '0');

    const statements = await generateMigration(
      read(`${latest}_snapshot.json`) as Parameters<typeof generateMigration>[0],
      generateDrizzleJson(schema, undefined, undefined, 'snake_case'),
    );

    // If this fails, run `pnpm --filter @expenses/api db:generate`.
    expect(statements).toEqual([]);
  });

  it('create the indexes that lists, sync, search and merchant matching rely on', async () => {
    const { rows } = await database.pool.query<{ indexname: string; indexdef: string }>(
      `SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = 'public'`,
    );
    const definitions = Object.fromEntries(rows.map((row) => [row.indexname, row.indexdef]));

    expect(definitions).toMatchObject({
      expenses_user_id_occurred_on_idx: expect.stringContaining(
        '(user_id, occurred_on DESC, id DESC) WHERE (deleted_at IS NULL)',
      ) as unknown,
      expenses_user_id_version_idx: expect.stringContaining('(user_id, version)') as unknown,
      expenses_user_id_category_id_idx: expect.stringContaining(
        '(user_id, category_id, occurred_on) WHERE (deleted_at IS NULL)',
      ) as unknown,
      expenses_search_tsv_idx: expect.stringContaining('USING gin (search_tsv)') as unknown,
      expenses_merchant_trgm_idx: expect.stringContaining(
        'USING gin (merchant_normalized gin_trgm_ops)',
      ) as unknown,
    });
  });
});

describe('schema constraints', () => {
  let userId: string;

  beforeEach(async () => {
    await database.reset();
    userId = await insertUser(database.db, 'ana@example.com');
  });

  const category = (values: Partial<typeof categories.$inferInsert> = {}) => ({
    id: uuidv7(),
    userId,
    name: 'Food',
    color: '#16A34A',
    version: 1,
    ...values,
  });

  const expense = (values: Partial<typeof expenses.$inferInsert> = {}) => ({
    id: uuidv7(),
    userId,
    amountMinor: 450,
    currency: 'USD',
    fxRate: '1',
    fxSource: 'identity' as const,
    amountDefaultMinor: 450,
    defaultCurrency: 'USD',
    occurredOn: '2026-06-15',
    source: 'manual' as const,
    fieldVersions: {},
    version: 1,
    ...values,
  });

  const violation = (constraint: string) => ({ cause: { constraint } });

  it('fills in a new user’s defaults', async () => {
    const [user] = await database.db.select().from(users);

    expect(user).toMatchObject({
      role: 'user',
      status: 'active',
      locale: 'en',
      aiEnabled: false,
      isDemo: false,
      budgetThresholds: [80, 100],
    });
  });

  it('keeps emails unique regardless of case', async () => {
    await expect(insertUser(database.db, 'ANA@Example.com')).rejects.toMatchObject(
      violation('users_email_unique'),
    );
  });

  it('keeps active category names unique per user, regardless of case', async () => {
    const { db } = database;
    const first = category();
    await db.insert(categories).values(first);

    await expect(db.insert(categories).values(category({ name: 'FOOD' }))).rejects.toMatchObject(
      violation('categories_user_id_name_active_uq'),
    );
    await db.insert(categories).values(category({ userId: await insertUser(db) }));

    // Archiving or deleting frees the name.
    await db.update(categories).set({ archivedAt: new Date() }).where(eq(categories.id, first.id));
    const second = category();
    await db.insert(categories).values(second);
    await db.update(categories).set({ deletedAt: new Date() }).where(eq(categories.id, second.id));
    await db.insert(categories).values(category());
  });

  it('copies each default category to a user once', async () => {
    await database.db.insert(categories).values(category({ defaultKey: 'dining' }));

    await expect(
      database.db.insert(categories).values(category({ name: 'Other', defaultKey: 'dining' })),
    ).rejects.toMatchObject(violation('categories_user_id_default_key_uq'));
  });

  it('keeps tag names unique until the tag is deleted', async () => {
    const { db } = database;
    const tag = () => ({ id: uuidv7(), userId, name: 'Trip', version: 1 });
    await db.insert(tags).values(tag());

    await expect(db.insert(tags).values(tag())).rejects.toMatchObject(
      violation('tags_user_id_name_active_uq'),
    );
    await db.update(tags).set({ deletedAt: new Date() });
    await db.insert(tags).values(tag());
  });

  it.each([
    ['expenses_amount_minor_check', { amountMinor: 0 }],
    ['expenses_amount_default_minor_check', { amountDefaultMinor: -1 }],
    ['expenses_fx_rate_check', { fxRate: '0' }],
    ['expenses_source_check', { source: 'other' as 'manual' }],
  ])('enforces %s', async (constraint, values) => {
    await expect(database.db.insert(expenses).values(expense(values))).rejects.toMatchObject(
      violation(constraint),
    );
  });

  it('returns money as numbers, and the date and rate as strings', async () => {
    const [row] = await database.db
      .insert(expenses)
      .values(expense({ amountMinor: Number.MAX_SAFE_INTEGER, fxRate: '3.7512345678' }))
      .returning();

    expect(row).toMatchObject({
      amountMinor: Number.MAX_SAFE_INTEGER,
      occurredOn: '2026-06-15',
      fxRate: '3.7512345678',
    });
  });

  it('generates the search vector from the merchant and note', async () => {
    const { db } = database;
    await db.insert(expenses).values(expense({ merchant: 'Blue Bottle', note: 'oat latte' }));
    await db.insert(expenses).values(expense({ merchant: null, note: null }));

    const matches = (word: string) =>
      db.$count(expenses, sql`${expenses.searchTsv} @@ plainto_tsquery('simple', ${word})`);

    expect(await matches('bottle')).toBe(1);
    expect(await matches('latte')).toBe(1);
    expect(await matches('tea')).toBe(0);
  });

  it('leaves an expense uncategorized when its category is hard-deleted', async () => {
    const { db } = database;
    const food = category();
    await db.insert(categories).values(food);
    await db.insert(expenses).values(expense({ categoryId: food.id }));

    await db.delete(categories);

    expect(await db.select({ categoryId: expenses.categoryId }).from(expenses)).toEqual([
      { categoryId: null },
    ]);
  });

  it('removes everything a user owns along with the user', async () => {
    const { db } = database;
    const food = category();
    const spent = expense({ categoryId: food.id });
    const tag = { id: uuidv7(), userId, name: 'Trip', version: 1 };
    await db.insert(categories).values(food);
    await db.insert(tags).values(tag);
    await db.insert(expenses).values(spent);
    await db.insert(expenseTags).values({ expenseId: spent.id, tagId: tag.id });
    await db
      .insert(refreshTokens)
      .values({ userId, familyId: uuidv7(), tokenHash: 'hash', expiresAt: new Date() });

    await db.delete(users);

    for (const table of [categories, tags, expenses, expenseTags, refreshTokens, userSyncState]) {
      expect(await db.$count(table)).toBe(0);
    }
  });
});
