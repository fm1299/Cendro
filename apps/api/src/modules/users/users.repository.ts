import { Inject, Injectable } from '@nestjs/common';
import { eq, type SQL } from 'drizzle-orm';

import type { Database } from '../../infra/db/client';
import { DB } from '../../infra/db/db.module';
import { violatedUniqueConstraint } from '../../infra/db/errors';
import { users, userSyncState } from '../../infra/db/schema';
import type { UserAccount } from './domain/user-account';

export type NewUser = Pick<UserAccount, 'email' | 'passwordHash' | 'defaultCurrency' | 'timeZone'> & {
  locale?: string;
};

/** What the account's owner can change, as columns. */
export type AccountChanges = Partial<
  Pick<
    UserAccount,
    'defaultCurrency' | 'timeZone' | 'locale' | 'budgetThresholds' | 'aiEnabled' | 'aiConsentAt'
  >
>;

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
      if (violatedUniqueConstraint(error) === 'users_email_unique') {
        return 'email_taken';
      }
      throw error;
    }
  }

  /** Changes the account's settings. Gives null when there is no such account. */
  async update(userId: string, changes: AccountChanges): Promise<UserAccount | null> {
    if (Object.keys(changes).length === 0) {
      return this.findById(userId);
    }
    const [user] = await this.db.update(users).set(changes).where(eq(users.id, userId)).returning(columns);
    return user ?? null;
  }

  /** Replaces the password. The argument is the Argon2id hash, never the password. */
  async setPasswordHash(userId: string, hash: string): Promise<boolean> {
    const changed = await this.db
      .update(users)
      .set({ passwordHash: hash })
      .where(eq(users.id, userId))
      .returning({ id: users.id });
    return changed.length > 0;
  }

  /** Removes the account. Everything the user owns goes with it, by the foreign keys' cascade. */
  async delete(userId: string): Promise<boolean> {
    const removed = await this.db.delete(users).where(eq(users.id, userId)).returning({ id: users.id });
    return removed.length > 0;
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
