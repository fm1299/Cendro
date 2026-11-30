import type { ExpenseFilter } from '@expenses/shared';
import { Inject, Injectable } from '@nestjs/common';
import { and, asc, count, desc, eq, gte, inArray, isNull, like, lte, or, type SQL, sql } from 'drizzle-orm';

import type { CursorPosition } from '../../common/pagination/cursor';
import { AppError } from '../../common/errors/app-error';
import type { Database, Transaction } from '../../infra/db/client';
import { DB } from '../../infra/db/db.module';
import { violatedUniqueConstraint } from '../../infra/db/errors';
import { expenses, expenseTags, tags } from '../../infra/db/schema';
import { bumpVersion, lockUserWrites } from '../../infra/db/sync-version';
import type { ExpenseRecord, StoredExpense } from './domain/expense';
import { normalizeMerchant } from './domain/merchant-normalize';

export type ExpenseWrite = Pick<
  ExpenseRecord,
  | 'amountMinor'
  | 'currency'
  | 'fxRate'
  | 'fxSource'
  | 'amountDefaultMinor'
  | 'defaultCurrency'
  | 'occurredOn'
  | 'categoryId'
  | 'merchant'
  | 'note'
  | 'fieldVersions'
  | 'version'
> & { merchantNormalized: string | null };

export type NewExpense = ExpenseWrite & Pick<ExpenseRecord, 'id' | 'source'>;

export type ExpenseChanges = ExpenseWrite | Pick<ExpenseRecord, 'deletedAt' | 'version'>;

/** One user's expenses while their writes are locked. */
export type LockedExpenses = {
  find: (id: string) => Promise<StoredExpense | null>;
  /** The sync version of the write about to be made. */
  nextVersion: () => Promise<number>;
  insert: (expense: NewExpense, tagIds: string[]) => Promise<void>;
  /** `tagIds`, when given, replaces the expense's tags. */
  update: (id: string, changes: ExpenseChanges, tagIds?: string[]) => Promise<void>;
};

export type ListOptions = Omit<ExpenseFilter, 'sort' | 'order'> & {
  sort: ExpenseFilter['sort'];
  order: ExpenseFilter['order'];
  after: CursorPosition | null;
  limit: number;
};

/** `sortKey` is the row's sort value as the database writes it, which a cursor carries back unchanged. */
export type ListedExpense = StoredExpense & { sortKey: string };

const columns = {
  id: expenses.id,
  amountMinor: expenses.amountMinor,
  currency: expenses.currency,
  fxRate: expenses.fxRate,
  fxSource: expenses.fxSource,
  amountDefaultMinor: expenses.amountDefaultMinor,
  defaultCurrency: expenses.defaultCurrency,
  occurredOn: expenses.occurredOn,
  categoryId: expenses.categoryId,
  merchant: expenses.merchant,
  note: expenses.note,
  source: expenses.source,
  recurringRuleId: expenses.recurringRuleId,
  fieldVersions: expenses.fieldVersions,
  version: expenses.version,
  createdAt: expenses.createdAt,
  updatedAt: expenses.updatedAt,
  deletedAt: expenses.deletedAt,
};

const sorts = {
  occurredOn: { column: expenses.occurredOn, key: sql<string>`${expenses.occurredOn}::text`, type: 'date' },
  amount: {
    column: expenses.amountDefaultMinor,
    key: sql<string>`${expenses.amountDefaultMinor}::text`,
    type: 'bigint',
  },
  // A JavaScript date would drop the microseconds, and the next page would skip or repeat rows.
  createdAt: {
    column: expenses.createdAt,
    key: sql<string>`to_char(${expenses.createdAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
    type: 'timestamptz',
  },
} as const;

/** `expense_tags` has no user id, so it is reached through the user's tags. */
async function withTags<T extends ExpenseRecord>(
  db: Database | Transaction,
  userId: string,
  rows: T[],
): Promise<(T & Pick<StoredExpense, 'tagIds' | 'linkedTagIds'>)[]> {
  if (rows.length === 0) {
    return [];
  }
  const links = await db
    .select({ expenseId: expenseTags.expenseId, tagId: expenseTags.tagId, deletedAt: tags.deletedAt })
    .from(expenseTags)
    .innerJoin(tags, and(eq(tags.id, expenseTags.tagId), eq(tags.userId, userId)))
    .where(
      inArray(
        expenseTags.expenseId,
        rows.map((row) => row.id),
      ),
    )
    .orderBy(asc(expenseTags.tagId));

  const byExpense = new Map<string, typeof links>();
  for (const link of links) {
    const own = byExpense.get(link.expenseId);
    if (own) {
      own.push(link);
    } else {
      byExpense.set(link.expenseId, [link]);
    }
  }

  return rows.map((row) => {
    const own = byExpense.get(row.id) ?? [];
    return {
      ...row,
      tagIds: own.filter((link) => link.deletedAt === null).map((link) => link.tagId),
      linkedTagIds: own.map((link) => link.tagId),
    };
  });
}

async function findOne(
  db: Database | Transaction,
  userId: string,
  id: string,
): Promise<StoredExpense | null> {
  const rows = await db
    .select(columns)
    .from(expenses)
    .where(and(eq(expenses.userId, userId), eq(expenses.id, id)));
  const [expense] = await withTags(db, userId, rows);
  return expense ?? null;
}

async function linkTags(tx: Transaction, userId: string, expenseId: string, tagIds: string[]): Promise<void> {
  if (tagIds.length === 0) {
    return;
  }
  // Only the user's own tags can be linked, whatever the caller checked.
  const owned = await tx
    .select({ id: tags.id })
    .from(tags)
    .where(and(eq(tags.userId, userId), inArray(tags.id, tagIds)));
  if (owned.length > 0) {
    await tx.insert(expenseTags).values(owned.map((tag) => ({ expenseId, tagId: tag.id })));
  }
}

function lockedExpenses(tx: Transaction, userId: string): LockedExpenses {
  const owned = (id: string) => and(eq(expenses.userId, userId), eq(expenses.id, id));

  return {
    find: (id) => findOne(tx, userId, id),
    nextVersion: () => bumpVersion(tx, userId),

    insert: async (expense, tagIds) => {
      await tx.insert(expenses).values({ ...expense, userId });
      await linkTags(tx, userId, expense.id, tagIds);
    },

    update: async (id, changes, tagIds) => {
      const [updated] = await tx
        .update(expenses)
        .set(changes)
        .where(owned(id))
        .returning({ id: expenses.id });
      if (!updated) {
        throw new Error('The expense was not updated');
      }
      if (tagIds) {
        await tx.delete(expenseTags).where(eq(expenseTags.expenseId, updated.id));
        await linkTags(tx, userId, updated.id, tagIds);
      }
    },
  };
}

/**
 * Every word of the search has to start a word of the merchant or note, so results narrow while typing. The
 * database splits the search the same way it split the text, and each word is quoted, so nothing typed is
 * read as search syntax. A search without words matches nothing.
 */
function matchesSearch(q: string): SQL {
  return sql`${expenses.searchTsv} @@ (
    SELECT to_tsquery('simple', string_agg('''' || replace(replace(lexeme, '\\', '\\\\'), '''', '''''') || ''':*', ' & '))
    FROM unnest(to_tsvector('simple', ${q}))
  )`;
}

function merchantMatches(merchant: string): SQL | undefined {
  const term = normalizeMerchant(merchant);
  if (term === null) {
    return sql`false`;
  }
  // A normalized term holds only letters, digits and spaces, so it has no LIKE wildcards.
  return or(like(expenses.merchantNormalized, `${term}%`), sql`${expenses.merchantNormalized} % ${term}`);
}

@Injectable()
export class ExpensesRepository {
  constructor(@Inject(DB) private readonly db: Database) {}

  find(userId: string, id: string): Promise<StoredExpense | null> {
    return findOne(this.db, userId, id);
  }

  async list(userId: string, options: ListOptions): Promise<ListedExpense[]> {
    const { sort, order, after, limit } = options;
    const { column, key, type } = sorts[sort];
    const direction = order === 'asc' ? asc : desc;
    // A row comparison, which an index on the same two columns can answer.
    const beyond =
      after &&
      sql`(${column}, ${expenses.id}) ${sql.raw(order === 'asc' ? '>' : '<')} (${after.key}::${sql.raw(type)}, ${after.id}::uuid)`;

    const rows = await this.db
      .select({ ...columns, sortKey: key })
      .from(expenses)
      .where(and(...this.conditions(userId, options), beyond ?? undefined))
      .orderBy(direction(column), direction(expenses.id))
      .limit(limit);
    return withTags(this.db, userId, rows);
  }

  /** Runs `work` in a transaction that the user's other writes wait for. */
  async withLock<T>(userId: string, work: (locked: LockedExpenses) => Promise<T>): Promise<T> {
    try {
      return await this.db.transaction(async (tx) => {
        await lockUserWrites(tx, userId);
        return work(lockedExpenses(tx, userId));
      });
    } catch (error) {
      // The caller looked for the id among the user's own rows first, so it belongs to someone else.
      if (violatedUniqueConstraint(error) === 'expenses_pkey') {
        throw new AppError('ID_CONFLICT', { cause: error });
      }
      throw error;
    }
  }

  private hasEveryTag(userId: string, tagIds: string[]): SQL {
    // Found once, from the tags' side, rather than checked for each of the user's expenses.
    const tagged = this.db
      .select({ id: expenseTags.expenseId })
      .from(expenseTags)
      .innerJoin(tags, eq(tags.id, expenseTags.tagId))
      .where(and(eq(tags.userId, userId), isNull(tags.deletedAt), inArray(tags.id, tagIds)))
      .groupBy(expenseTags.expenseId)
      .having(eq(count(), tagIds.length));
    return inArray(expenses.id, tagged);
  }

  private conditions(userId: string, filters: ListOptions): (SQL | undefined)[] {
    const { from, to, categoryId, tagId, minAmount, maxAmount, merchant, q } = filters;
    const categoryIds = categoryId?.filter((id) => id !== 'none') ?? [];

    return [
      eq(expenses.userId, userId),
      isNull(expenses.deletedAt),
      from === undefined ? undefined : gte(expenses.occurredOn, from),
      to === undefined ? undefined : lte(expenses.occurredOn, to),
      categoryId === undefined
        ? undefined
        : or(
            categoryIds.length > 0 ? inArray(expenses.categoryId, categoryIds) : undefined,
            categoryId.includes('none') ? isNull(expenses.categoryId) : undefined,
          ),
      tagId === undefined ? undefined : this.hasEveryTag(userId, [...new Set(tagId)]),
      minAmount === undefined ? undefined : gte(expenses.amountDefaultMinor, minAmount),
      maxAmount === undefined ? undefined : lte(expenses.amountDefaultMinor, maxAmount),
      merchant === undefined ? undefined : merchantMatches(merchant),
      q === undefined ? undefined : matchesSearch(q),
    ];
  }
}
