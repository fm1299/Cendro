/** Column types and helpers shared by the tables (ARCHITECTURE §3.1). */
import { type AnyColumn, type SQL, sql } from 'drizzle-orm';
import { bigint, customType, timestamp, uuid } from 'drizzle-orm/pg-core';
import { v7 as uuidv7 } from 'uuid';

/** Case-insensitive text. Needs the `citext` extension. */
export const citext = customType<{ data: string }>({ dataType: () => 'citext' });

export const tsvector = customType<{ data: string }>({ dataType: () => 'tsvector' });

export const timestamptz = () => timestamp({ withTimezone: true });

/** The key of a server-only row. Syncable rows get their id from the client instead. */
export const serverId = () =>
  uuid()
    .primaryKey()
    .$defaultFn(() => uuidv7());

export const createdAt = () => timestamptz().notNull().defaultNow();

export const updatedAt = () =>
  timestamptz()
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

/** The columns of every table that clients sync. `version` comes from `bumpVersion` only. */
export const syncColumns = () => ({
  version: bigint({ mode: 'number' }).notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  deletedAt: timestamptz(),
});

/** `column IN (…)` for a CHECK constraint, which can't take query parameters. Only for fixed values. */
export function oneOf(column: AnyColumn, values: readonly string[]): SQL {
  const list = values.map((value) => `'${value}'`).join(', ');
  return sql`${column} IN (${sql.raw(list)})`;
}
