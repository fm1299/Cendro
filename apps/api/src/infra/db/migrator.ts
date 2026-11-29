import { join } from 'node:path';

import { migrate } from 'drizzle-orm/node-postgres/migrator';

import { createDatabase, createPool } from './client';

const MIGRATIONS_FOLDER = join(__dirname, 'migrations');

/** Applies the migrations that the database doesn't have yet. */
export async function runMigrations(connectionString: string): Promise<void> {
  const pool = createPool(connectionString);
  try {
    await migrate(createDatabase(pool), { migrationsFolder: MIGRATIONS_FOLDER });
  } finally {
    await pool.end();
  }
}
