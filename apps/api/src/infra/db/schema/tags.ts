import { sql } from 'drizzle-orm';
import { index, pgTable, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

import { syncColumns } from './columns';
import { users } from './users';

export const tags = pgTable(
  'tags',
  {
    id: uuid().primaryKey(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    ...syncColumns(),
  },
  (table) => [
    uniqueIndex('tags_user_id_name_active_uq')
      .on(table.userId, sql`lower(${table.name})`)
      .where(sql`${table.deletedAt} IS NULL`),
    index('tags_user_id_version_idx').on(table.userId, table.version),
  ],
);
