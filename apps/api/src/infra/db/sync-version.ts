import { eq, sql } from 'drizzle-orm';

import type { Transaction } from './client';
import { userSyncState } from './schema';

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
