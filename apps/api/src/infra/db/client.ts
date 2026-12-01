/** The connection, without Nest, so that scripts and tests use the same setup as the app. */
import { sql } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';

import * as schema from './schema';

/** Without this, a request would wait forever while the database is unreachable. */
const CONNECTION_TIMEOUT_MS = 5000;

export type Database = NodePgDatabase<typeof schema>;

/** What `db.transaction` passes to its callback. A `Database` is not one. */
export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

export function createPool(connectionString: string): Pool {
  return new Pool({ connectionString, connectionTimeoutMillis: CONNECTION_TIMEOUT_MS });
}

export function createDatabase(pool: Pool): Database {
  return drizzle(pool, { schema, casing: 'snake_case' });
}

/** Resolves when the database answers a query. */
export async function pingDatabase(db: Database): Promise<void> {
  await db.execute(sql`select 1`);
}
