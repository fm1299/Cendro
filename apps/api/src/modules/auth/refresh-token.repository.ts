import { Inject, Injectable } from '@nestjs/common';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { v7 as uuidv7 } from 'uuid';

import type { Database, Transaction } from '../../infra/db/client';
import { DB } from '../../infra/db/db.module';
import { refreshTokens } from '../../infra/db/schema';

export type RefreshTokenRecord = {
  id: string;
  userId: string;
  familyId: string;
  tokenHash: string;
  deviceInfo: string | null;
  expiresAt: Date;
  revokedAt: Date | null;
  replacedById: string | null;
};

export type NewRefreshToken = Pick<RefreshTokenRecord, 'tokenHash' | 'expiresAt'>;

/** What can be done to a user's sessions while holding their lock. */
export type LockedSessions = {
  findById: (userId: string, id: string) => Promise<RefreshTokenRecord | null>;
  /** Revokes `current` and puts `next` in its place, in the same family. */
  rotate: (userId: string, current: RefreshTokenRecord, next: NewRefreshToken, now: Date) => Promise<void>;
  revokeFamily: (userId: string, familyId: string, now: Date) => Promise<void>;
};

async function findOne(db: Database | Transaction, tokenHash: string): Promise<RefreshTokenRecord | null> {
  const [token] = await db.select().from(refreshTokens).where(eq(refreshTokens.tokenHash, tokenHash));
  return token ?? null;
}

function sessionsIn(tx: Transaction): LockedSessions {
  return {
    findById: async (userId, id) => {
      const [token] = await tx
        .select()
        .from(refreshTokens)
        .where(and(eq(refreshTokens.userId, userId), eq(refreshTokens.id, id)));
      return token ?? null;
    },

    rotate: async (userId, current, next, now) => {
      const id = uuidv7();
      const { familyId, deviceInfo } = current;
      await tx.insert(refreshTokens).values({ id, userId, familyId, deviceInfo, ...next });
      await tx
        .update(refreshTokens)
        .set({ revokedAt: now, replacedById: id })
        .where(and(eq(refreshTokens.userId, userId), eq(refreshTokens.id, current.id)));
    },

    revokeFamily: async (userId, familyId, now) => {
      await tx
        .update(refreshTokens)
        .set({ revokedAt: now })
        .where(
          and(
            eq(refreshTokens.userId, userId),
            eq(refreshTokens.familyId, familyId),
            isNull(refreshTokens.revokedAt),
          ),
        );
    },
  };
}

@Injectable()
export class RefreshTokenRepository {
  constructor(@Inject(DB) private readonly db: Database) {}

  async create(
    userId: string,
    token: NewRefreshToken & Pick<RefreshTokenRecord, 'familyId' | 'deviceInfo'>,
  ): Promise<void> {
    await this.db.insert(refreshTokens).values({ userId, ...token });
  }

  /** Ends every session of the user, whatever device it is on. */
  async revokeAll(userId: string, now: Date): Promise<void> {
    await this.db.transaction(async (tx) => {
      // The lock that rotations take, so that a token being rotated at this moment can't escape.
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${userId}, 0))`);
      await tx
        .update(refreshTokens)
        .set({ revokedAt: now })
        .where(and(eq(refreshTokens.userId, userId), isNull(refreshTokens.revokedAt)));
    });
  }

  /**
   * Runs `work` in a transaction, holding the lock of the token's user, so that rotations and revocations of
   * their sessions take turns. Without it, revoking a family could miss a token being rotated at that moment.
   * The token is looked up by its hash alone, since the caller isn't signed in yet.
   */
  withLock<T>(
    tokenHash: string,
    work: (token: RefreshTokenRecord | null, sessions: LockedSessions) => Promise<T>,
  ): Promise<T> {
    return this.db.transaction(async (tx) => {
      const sessions = sessionsIn(tx);
      const found = await findOne(tx, tokenHash);
      if (!found) {
        return work(null, sessions);
      }
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${found.userId}, 0))`);
      // Read again: whoever held the lock may have changed it.
      return work(await findOne(tx, tokenHash), sessions);
    });
  }
}
