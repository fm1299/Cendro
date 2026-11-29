import { randomUUID } from 'node:crypto';

import type { Pool } from 'pg';
import { inject } from 'vitest';

import { createDatabase, createPool, type Database } from '../../src/infra/db/client';
import { users, userSyncState } from '../../src/infra/db/schema';
import { createDatabaseOnServer, databaseUrl, TEMPLATE_DATABASE } from './server';

export type TestDatabase = {
  url: string;
  pool: Pool;
  db: Database;
  /** Empties every table. */
  reset: () => Promise<void>;
  close: () => Promise<void>;
};

/**
 * A database of its own, so that test files can run in parallel. It is migrated unless `empty` is set,
 * and it disappears with the server at the end of the run.
 */
export async function createTestDatabase({ empty = false } = {}): Promise<TestDatabase> {
  const serverUrl = inject('postgresUrl');
  const name = `test_${randomUUID().replaceAll('-', '')}`;
  await createDatabaseOnServer(serverUrl, name, empty ? 'template0' : TEMPLATE_DATABASE);

  const url = databaseUrl(serverUrl, name);
  const pool = createPool(url);

  return {
    url,
    pool,
    db: createDatabase(pool),
    reset: async () => {
      const { rows } = await pool.query<{ tables: string }>(
        `SELECT string_agg(format('%I', tablename), ', ') AS tables FROM pg_tables WHERE schemaname = 'public'`,
      );
      await pool.query(`TRUNCATE ${rows[0]?.tables ?? ''} CASCADE`);
    },
    close: () => pool.end(),
  };
}

/** A user with the sync state that registration creates. */
export async function insertUser(db: Database, email = `${randomUUID()}@example.com`): Promise<string> {
  const [user] = await db
    .insert(users)
    .values({ email, defaultCurrency: 'USD', timeZone: 'America/Lima' })
    .returning({ id: users.id });
  if (!user) {
    throw new Error('The user was not inserted');
  }
  await db.insert(userSyncState).values({ userId: user.id });
  return user.id;
}
