import { index, pgTable, text, uuid } from 'drizzle-orm/pg-core';

import { createdAt, serverId, timestamptz } from './columns';
import { users } from './users';

const userId = () =>
  uuid()
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' });

export const refreshTokens = pgTable(
  'refresh_tokens',
  {
    id: serverId(),
    userId: userId(),
    /** Shared by a login's token and all its rotations, so that reuse can revoke them together. */
    familyId: uuid().notNull(),
    /** SHA-256 of the token. The token itself is never stored. */
    tokenHash: text().notNull().unique('refresh_tokens_token_hash_unique'),
    deviceInfo: text(),
    createdAt: createdAt(),
    expiresAt: timestamptz().notNull(),
    revokedAt: timestamptz(),
    replacedById: uuid(),
  },
  (table) => [
    index('refresh_tokens_user_id_idx').on(table.userId),
    index('refresh_tokens_family_id_idx').on(table.familyId),
  ],
);

export const passwordResetTokens = pgTable(
  'password_reset_tokens',
  {
    id: serverId(),
    userId: userId(),
    tokenHash: text().notNull().unique('password_reset_tokens_token_hash_unique'),
    expiresAt: timestamptz().notNull(),
    usedAt: timestamptz(),
    createdAt: createdAt(),
  },
  (table) => [index('password_reset_tokens_user_id_idx').on(table.userId)],
);
