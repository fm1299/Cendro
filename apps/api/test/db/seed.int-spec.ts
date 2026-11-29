import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { defaultCategories } from '../../src/infra/db/schema';
import { DEFAULT_CATEGORIES, seedDefaultCategories } from '../../src/infra/db/seed/default-categories';
import { createTestDatabase, type TestDatabase } from '../support/test-db';

describe('seedDefaultCategories', () => {
  let database: TestDatabase;

  beforeAll(async () => {
    database = await createTestDatabase();
  });

  afterAll(async () => {
    await database.close();
  });

  const rows = () => database.db.select().from(defaultCategories).orderBy(defaultCategories.sortOrder);

  it('adds the templates in order, and keeps later changes when run again', async () => {
    const { db } = database;
    await seedDefaultCategories(db);

    expect((await rows()).map((row) => row.key)).toEqual(DEFAULT_CATEGORIES.map(({ key }) => key));

    await db.update(defaultCategories).set({ name: 'Food' }).where(eq(defaultCategories.key, 'groceries'));
    await seedDefaultCategories(db);

    const after = await rows();
    expect(after).toHaveLength(DEFAULT_CATEGORIES.length);
    expect(after[0]).toMatchObject({ key: 'groceries', name: 'Food' });
  });
});
