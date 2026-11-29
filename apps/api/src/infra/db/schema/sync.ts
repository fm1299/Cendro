import { bigint, pgTable, uuid } from 'drizzle-orm/pg-core';

import { users } from './users';

/** One row per user. `lastVersion` is advanced only by `bumpVersion` (ADR-0005). */
export const userSyncState = pgTable('user_sync_state', {
  userId: uuid()
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  lastVersion: bigint({ mode: 'number' }).notNull().default(0),
});
