import { type UserRole, userRoleSchema } from '@expenses/shared';
import { sql } from 'drizzle-orm';
import { boolean, char, check, integer, pgTable, text } from 'drizzle-orm/pg-core';

import { citext, createdAt, oneOf, serverId, timestamptz, updatedAt } from './columns';

export const USER_STATUSES = ['active', 'disabled'] as const;

export type UserStatus = (typeof USER_STATUSES)[number];

export const users = pgTable(
  'users',
  {
    id: serverId(),
    email: citext().notNull().unique(),
    /** Argon2id. Null for social-only accounts. */
    passwordHash: text(),
    emailVerifiedAt: timestamptz(),
    role: text().$type<UserRole>().notNull().default('user'),
    status: text().$type<UserStatus>().notNull().default('active'),
    defaultCurrency: char({ length: 3 }).notNull(),
    timeZone: text().notNull(),
    locale: text().notNull().default('en'),
    aiEnabled: boolean().notNull().default(false),
    aiConsentAt: timestamptz(),
    aiDailyRequestLimit: integer(),
    budgetThresholds: integer()
      .array()
      .notNull()
      .default(sql`'{80,100}'`),
    isDemo: boolean().notNull().default(false),
    demoExpiresAt: timestamptz(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    check('users_role_check', oneOf(table.role, userRoleSchema.options)),
    check('users_status_check', oneOf(table.status, USER_STATUSES)),
  ],
);
