import { Inject, Injectable } from '@nestjs/common';
import { eq, type SQL } from 'drizzle-orm';

import type { Database } from '../../infra/db/client';
import { DB } from '../../infra/db/db.module';
import { users, userSyncState } from '../../infra/db/schema';
import type { UserAccount } from './domain/user-account';

export type NewUser = Pick<UserAccount, 'email' | 'passwordHash' | 'defaultCurrency' | 'timeZone'> & {
  locale?: string;
};

const columns = {
  id: users.id,
  email: users.email,
  passwordHash: users.passwordHash,
  role: users.role,
  status: users.status,
  defaultCurrency: users.defaultCurrency,
  timeZone: users.timeZone,
  locale: users.locale,
  aiEnabled: users.aiEnabled,
  aiConsentAt: users.aiConsentAt,
  budgetThresholds: users.budgetThresholds,
  isDemo: users.isDemo,
};

/** Drizzle wraps the driver's error, which names the constraint. */
function isEmailTaken(error: unknown): boolean {
  const cause = error instanceof Error ? error.cause : undefined;
  return (
    typeof cause === 'object' &&
    cause !== null &&
    'code' in cause &&
    cause.code === '23505' &&
    'constraint' in cause &&
    cause.constraint === 'users_email_unique'
  );
}

@Injectable()
export class UsersRepository {
  constructor(@Inject(DB) private readonly db: Database) {}

  /** Creates the user together with the sync state every later write needs. */
  async create(values: NewUser): Promise<UserAccount | 'email_taken'> {
    try {
      return await this.db.transaction(async (tx) => {
        const [user] = await tx.insert(users).values(values).returning(columns);
        if (!user) {
          throw new Error('The user was not inserted');
        }
        await tx.insert(userSyncState).values({ userId: user.id });
        return user;
      });
    } catch (error) {
      if (isEmailTaken(error)) {
        return 'email_taken';
      }
      throw error;
    }
  }

  findById(userId: string): Promise<UserAccount | null> {
    return this.findOne(eq(users.id, userId));
  }

  /** For signing in, before there is a user id. Case-insensitive, since the column is `citext`. */
  findByEmail(email: string): Promise<UserAccount | null> {
    return this.findOne(eq(users.email, email));
  }

  private async findOne(where: SQL): Promise<UserAccount | null> {
    const [user] = await this.db.select(columns).from(users).where(where).limit(1);
    return user ?? null;
  }
}
