import { Inject, Injectable } from '@nestjs/common';
import { and, eq, gt, isNull } from 'drizzle-orm';

import type { Database } from '../../infra/db/client';
import { DB } from '../../infra/db/db.module';
import { passwordResetTokens } from '../../infra/db/schema';

export type NewResetToken = { tokenHash: string; expiresAt: Date };

@Injectable()
export class PasswordResetRepository {
  constructor(@Inject(DB) private readonly db: Database) {}

  /** Stores the user's new token. Any earlier one that was not used goes, so that only the latest email works. */
  async replaceFor(userId: string, token: NewResetToken): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx
        .delete(passwordResetTokens)
        .where(and(eq(passwordResetTokens.userId, userId), isNull(passwordResetTokens.usedAt)));
      await tx.insert(passwordResetTokens).values({ userId, ...token });
    });
  }

  /**
   * Uses a token up, and gives the user it was for. It is one statement, so that of two requests with the same
   * token only one gets the user, and it gives nothing for a token that is unknown, used or past its time.
   */
  async consume(tokenHash: string, now: Date): Promise<string | null> {
    const [token] = await this.db
      .update(passwordResetTokens)
      .set({ usedAt: now })
      .where(
        and(
          eq(passwordResetTokens.tokenHash, tokenHash),
          isNull(passwordResetTokens.usedAt),
          gt(passwordResetTokens.expiresAt, now),
        ),
      )
      .returning({ userId: passwordResetTokens.userId });
    return token?.userId ?? null;
  }
}
