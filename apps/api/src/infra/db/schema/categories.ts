import { sql } from 'drizzle-orm';
import { char, index, integer, pgTable, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

import { syncColumns, timestamptz } from './columns';
import { users } from './users';

/** The templates copied into each new account (ADR-0010). */
export const defaultCategories = pgTable('default_categories', {
  key: text().primaryKey(),
  name: text().notNull(),
  color: char({ length: 7 }).notNull(),
  icon: text().notNull(),
  sortOrder: integer().notNull(),
});

export const categories = pgTable(
  'categories',
  {
    id: uuid().primaryKey(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** The template it was copied from. Not a foreign key, so templates can be removed. */
    defaultKey: text(),
    name: text().notNull(),
    color: char({ length: 7 }).notNull(),
    icon: text(),
    archivedAt: timestamptz(),
    ...syncColumns(),
  },
  (table) => [
    uniqueIndex('categories_user_id_name_active_uq')
      .on(table.userId, sql`lower(${table.name})`)
      .where(sql`${table.deletedAt} IS NULL AND ${table.archivedAt} IS NULL`),
    // Makes copying the defaults safe to repeat.
    uniqueIndex('categories_user_id_default_key_uq')
      .on(table.userId, table.defaultKey)
      .where(sql`${table.defaultKey} IS NOT NULL`),
    index('categories_user_id_version_idx').on(table.userId, table.version),
  ],
);
