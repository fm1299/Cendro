import { eq, sql } from 'drizzle-orm';

import type { Transaction } from './client';
import { userSyncState } from './schema';

/**
 * Makes the user's writes wait until this transaction ends, without allocating a version. A write that reads
 * before it decides takes this first, so that what it read can't change under it.
 */
export async function lockUserWrites(tx: Transaction, userId: string): Promise<void> {
  // The same row lock `bumpVersion` takes.
  await tx
    .select({ userId: userSyncState.userId })
    .from(userSyncState)
    .where(eq(userSyncState.userId, userId))
    .for('no key update');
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

  // Registration creates the row, so its absence is a bug.
  if (!row) {
    throw new Error(`No sync state for user ${userId}`);
  }
  return row.version;
}
