import { Inject, Injectable } from '@nestjs/common';
import { and, eq, gte, isNull, lte, sql } from 'drizzle-orm';

import type { Database } from '../../infra/db/client';
import { DB } from '../../infra/db/db.module';
import { expenses } from '../../infra/db/schema';
import type { CategoryRow } from './domain/summary';

@Injectable()
export class ReportsRepository {
  constructor(@Inject(DB) private readonly db: Database) {}

  /**
   * What the user spent between two days, inclusive, by category. The database does the adding, over the
   * amounts in the default currency, and deleted expenses are left out (FR-REP-4).
   */
  async totalsByCategory(userId: string, from: string, to: string): Promise<CategoryRow[]> {
    const rows = await this.db
      .select({
        categoryId: expenses.categoryId,
        // The sum of a bigint is a numeric, which the driver hands over as text.
        total: sql<string>`sum(${expenses.amountDefaultMinor})`,
        count: sql<string>`count(*)`,
      })
      .from(expenses)
      .where(
        and(
          eq(expenses.userId, userId),
          isNull(expenses.deletedAt),
          gte(expenses.occurredOn, from),
          lte(expenses.occurredOn, to),
        ),
      )
      .groupBy(expenses.categoryId);

    return rows.map(({ categoryId, total, count }) => ({
      categoryId,
      totalMinor: Number(total),
      count: Number(count),
    }));
  }
}
