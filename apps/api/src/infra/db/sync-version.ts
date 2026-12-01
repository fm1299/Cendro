import { eq, sql } from 'drizzle-orm';

import { AppError } from '../../common/errors/app-error';
import type { Transaction } from './client';
import { userSyncState } from './schema';

/**
 * The user has no sync state when the account was deleted, which an access token outlives by a few minutes
 * (ARCHITECTURE §6). Registration creates the row, so there is no other way for it to be missing. Whoever holds
 * the token is no longer anyone, and a write must say so instead of failing on a foreign key.
 */
function accountIsGone(userId: string): AppError {
  return new AppError('UNAUTHENTICATED', { cause: new Error(`No sync state for user ${userId}`) });
}

/**
 * Makes the user's writes wait until this transaction ends, without allocating a version. A write that reads
 * before it decides takes this first, so that what it read can't change under it.
 */
export async function lockUserWrites(tx: Transaction, userId: string): Promise<void> {
  // The same row lock `bumpVersion` takes.
  const rows = await tx
    .select({ userId: userSyncState.userId })
    .from(userSyncState)
    .where(eq(userSyncState.userId, userId))
    .for('no key update');
  if (rows.length === 0) {
    throw accountIsGone(userId);
  }
}

/**
 * Allocates the user's next sync version (ADR-0005). Call it in the same transaction as the write that
 * stores the version: the lock it takes on the user's row lasts until commit, so versions become visible
 * in order and a pull can't skip one.
 */
export async function bumpVersion(tx: Transaction, userId: string): Promise<number> {
  const [row] = await tx
    .update(userSyncState)
    .set({ lastVersion: sql`${userSyncState.lastVersion} + 1` })
    .where(eq(userSyncState.userId, userId))
    .returning({ version: userSyncState.lastVersion });

  if (!row) {
    throw accountIsGone(userId);
  }
  return row.version;
}
