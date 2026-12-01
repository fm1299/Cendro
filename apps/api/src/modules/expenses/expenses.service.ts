import {
  type CreateExpense,
  type Expense,
  type ExpenseFilter,
  type ExpenseListQuery,
  localDateSchema,
  type Page,
  timestampSchema,
  type UpdateExpense,
} from '@expenses/shared';
import { Injectable } from '@nestjs/common';
import { z } from 'zod';

import { AppError } from '../../common/errors/app-error';
import { decodeCursor, encodeCursor, hashFilters } from '../../common/pagination/cursor';
import { CategoriesService } from '../categories';
import { type Conversion, FxService } from '../fx';
import { TagsService } from '../tags';
import { UsersService } from '../users';
import { csvChunks } from './csv/csv-export';
import { canonicalRate, isReplayOf, type StoredExpense, toExpense } from './domain/expense';
import { changedFields, EXPENSE_FIELDS, type ExpenseValues, stampFields } from './domain/field-versions';
import { normalizeMerchant } from './domain/merchant-normalize';
import { type ExpenseWrite, ExpensesRepository } from './expenses.repository';

const sortKeySchemas = {
  occurredOn: localDateSchema,
  amount: z.string().regex(/^\d{1,15}$/),
  createdAt: timestampSchema,
} satisfies Record<ExpenseListQuery['sort'], z.ZodType<string>>;

/** How many expenses an export reads at a time. */
const EXPORT_PAGE_SIZE = 100;

/** No filters, in the order of the list. */
const ALL: ExpenseFilter = { sort: 'occurredOn', order: 'desc' };

type References = { categoryId?: string | null; tagIds?: string[] };

/** The expense if it can be changed from `expectedVersion`. Someone else's is as missing as an unknown one. */
function requireEditable(expense: StoredExpense | null, expectedVersion: number): StoredExpense {
  if (expense?.deletedAt !== null) {
    throw new AppError('NOT_FOUND');
  }
  if (expense.version !== expectedVersion) {
    throw new AppError('VERSION_CONFLICT', { details: { current: toExpense(expense) } });
  }
  return expense;
}

function invalidFields(errors: { path: string; code: string; message: string }[]): AppError {
  return new AppError('VALIDATION_FAILED', { detail: 'One or more fields are invalid.', errors });
}

/** Receipts and AI suggestions don't exist yet, so no id can name one. */
function refuseUnavailable({ receiptId, suggestionId }: { receiptId?: string; suggestionId?: string }): void {
  const errors = [
    ...(receiptId ? [{ path: 'receiptId', code: 'unknown_receipt', message: 'No such receipt' }] : []),
    ...(suggestionId
      ? [{ path: 'suggestionId', code: 'unknown_suggestion', message: 'No such suggestion' }]
      : []),
  ];
  if (errors.length > 0) {
    throw invalidFields(errors);
  }
}

function replayed(existing: StoredExpense, input: CreateExpense) {
  if (!isReplayOf(existing, input)) {
    throw new AppError('ID_CONFLICT');
  }
  return { expense: toExpense(existing), created: false };
}

/** The columns to store for the values an expense should have. Tags are stored as links instead. */
function toWrite(values: ExpenseValues): Omit<ExpenseWrite, 'version' | 'fieldVersions'> {
  const { amountMinor, currency, occurredOn, categoryId, merchant, note } = values;
  const { fxRate, fxSource, amountDefaultMinor, defaultCurrency } = values;
  return {
    amountMinor,
    currency,
    occurredOn,
    categoryId,
    merchant,
    merchantNormalized: merchant === null ? null : normalizeMerchant(merchant),
    note,
    fxRate,
    fxSource,
    amountDefaultMinor,
    defaultCurrency,
  };
}

/** What a change leaves a field as. `null` clears it, so only `undefined` means "unchanged". */
function orCurrent<T>(change: T | undefined, current: T): T {
  return change === undefined ? current : change;
}

@Injectable()
export class ExpensesService {
  constructor(
    private readonly expenses: ExpensesRepository,
    private readonly categories: CategoriesService,
    private readonly tags: TagsService,
    private readonly users: UsersService,
    private readonly fx: FxService,
  ) {}

  async list(userId: string, { cursor, limit, ...query }: ExpenseListQuery): Promise<Page<Expense>> {
    const { sort, order, ...filters } = query;
    const scope = { sort: `${sort}:${order}`, filtersHash: hashFilters(filters) };
    const after = cursor === undefined ? null : decodeCursor(cursor, scope, sortKeySchemas[sort]);

    // One more than asked for tells whether there is a next page.
    const rows = await this.expenses.list(userId, { ...query, after, limit: limit + 1 });
    const page = rows.slice(0, limit);
    const last = page.at(-1);
    return {
      items: page.map(toExpense),
      nextCursor:
        rows.length > limit && last ? encodeCursor(scope, { key: last.sortKey, id: last.id }) : null,
    };
  }

  /**
   * Every expense the filters match, a page at a time, in the order the list would show them. Pages are read
   * as they are asked for, so a caller that writes them out as it goes never holds them all.
   */
  async *pages(userId: string, filter: ExpenseFilter = ALL): AsyncGenerator<Expense[]> {
    let cursor: string | undefined;
    do {
      const page = await this.list(userId, { ...filter, limit: EXPORT_PAGE_SIZE, cursor });
      if (page.items.length > 0) {
        yield page.items;
      }
      cursor = page.nextCursor ?? undefined;
    } while (cursor !== undefined);
  }

  /** The expenses the filters match as the text of a CSV file, produced as it is read (FR-EXP-9). */
  async *exportCsv(userId: string, filter: ExpenseFilter): AsyncGenerator<string> {
    const [categories, tags] = await Promise.all([
      this.categories.list(userId, { includeArchived: true }),
      this.tags.list(userId),
    ]);
    const categoryNames = new Map(categories.map(({ id, name }) => [id, name]));
    const tagNames = new Map(tags.map(({ id, name }) => [id, name]));
    yield* csvChunks(this.pages(userId, filter), {
      categoryName: (id) => categoryNames.get(id),
      tagName: (id) => tagNames.get(id),
    });
  }

  async get(userId: string, id: string): Promise<Expense> {
    const expense = await this.expenses.find(userId, id);
    if (expense?.deletedAt !== null) {
      throw new AppError('NOT_FOUND');
    }
    return toExpense(expense);
  }

  /** `created` is false when this repeats a request that already succeeded. */
  async create(userId: string, input: CreateExpense): Promise<{ expense: Expense; created: boolean }> {
    refuseUnavailable(input);
    // Before the references, so that a repeat succeeds even if they have changed since.
    const existing = await this.expenses.find(userId, input.id);
    if (existing) {
      return replayed(existing, input);
    }

    // Done before the lock: these use connections of their own, which waiting writers could be holding.
    await this.checkReferences(userId, input);
    const { defaultCurrency } = await this.users.getSignedIn(userId);
    const values: ExpenseValues = {
      amountMinor: input.amountMinor,
      currency: input.currency,
      occurredOn: input.occurredOn,
      categoryId: input.categoryId ?? null,
      merchant: input.merchant ?? null,
      note: input.note ?? null,
      tagIds: input.tagIds ?? [],
      ...this.fx.convert(input, defaultCurrency, input.fxRate),
    };

    return this.expenses.withLock(userId, async (locked) => {
      // A copy of the same request may have got here first.
      const raced = await locked.find(input.id);
      if (raced) {
        return replayed(raced, input);
      }
      const version = await locked.nextVersion();
      await locked.insert(
        {
          ...toWrite(values),
          id: input.id,
          source: input.source ?? 'manual',
          version,
          fieldVersions: stampFields({}, EXPENSE_FIELDS, version),
        },
        values.tagIds,
      );
      const stored = await locked.find(input.id);
      return { expense: toExpense(requireEditable(stored, version)), created: true };
    });
  }

  async update(userId: string, id: string, input: UpdateExpense): Promise<Expense> {
    const { expectedVersion } = input;
    refuseUnavailable(input);
    const current = requireEditable(await this.expenses.find(userId, id), expectedVersion);
    // A category the expense already has stays valid, even once archived.
    await this.checkReferences(userId, {
      categoryId: input.categoryId === current.categoryId ? undefined : input.categoryId,
      tagIds: input.tagIds,
    });

    const money = {
      amountMinor: input.amountMinor ?? current.amountMinor,
      currency: input.currency ?? current.currency,
    };
    const values: ExpenseValues = {
      ...money,
      occurredOn: input.occurredOn ?? current.occurredOn,
      categoryId: orCurrent(input.categoryId, current.categoryId),
      merchant: orCurrent(input.merchant, current.merchant),
      note: orCurrent(input.note, current.note),
      tagIds: input.tagIds ?? current.tagIds,
      ...(await this.reconvert(userId, current, money, input.fxRate)),
    };
    const fields = changedFields(toExpense(current), values);
    // Nothing to write, so nothing for other devices to pull.
    if (fields.length === 0) {
      return toExpense(current);
    }

    return this.expenses.withLock(userId, async (locked) => {
      // Still at the version everything above was worked out from.
      const latest = requireEditable(await locked.find(id), expectedVersion);
      const version = await locked.nextVersion();
      await locked.update(
        id,
        { ...toWrite(values), version, fieldVersions: stampFields(latest.fieldVersions, fields, version) },
        fields.includes('tagIds') ? values.tagIds : undefined,
      );
      return toExpense(requireEditable(await locked.find(id), version));
    });
  }

  /** A soft delete, so that other devices learn of it. Safe to repeat. */
  delete(userId: string, id: string): Promise<void> {
    return this.expenses.withLock(userId, async (locked) => {
      const current = await locked.find(id);
      if (!current) {
        throw new AppError('NOT_FOUND');
      }
      if (current.deletedAt === null) {
        await locked.update(id, { deletedAt: new Date(), version: await locked.nextVersion() });
      }
    });
  }

  /**
   * The conversion is a snapshot. While the currency stays, so do the rate and the currency it was converted
   * into, even if the user's default has changed since: an edit then needs no new rate. A new currency or rate
   * converts into the current default.
   */
  private async reconvert(
    userId: string,
    current: StoredExpense,
    money: { amountMinor: number; currency: string },
    manualRate: string | undefined,
  ): Promise<Conversion> {
    // Written the way a stored rate is read, so that the same rate doesn't count as a change.
    const given = manualRate === undefined ? undefined : canonicalRate(manualRate);
    const kept = current.fxSource === 'identity' ? undefined : canonicalRate(current.fxRate);

    // Sending back the rate the expense already has isn't a new rate.
    if (money.currency === current.currency && (given === undefined || given === kept)) {
      const conversion = this.fx.convert(money, current.defaultCurrency, kept);
      return { ...conversion, fxSource: current.fxSource };
    }
    const { defaultCurrency } = await this.users.getSignedIn(userId);
    return this.fx.convert(money, defaultCurrency, given);
  }

  /** The category and tags have to be the user's own, and a category given to an expense can't be archived. */
  private async checkReferences(userId: string, { categoryId, tagIds }: References): Promise<void> {
    const errors = [];
    if (categoryId) {
      const status = await this.categories.statusOf(userId, categoryId);
      if (status === null) {
        errors.push({ path: 'categoryId', code: 'unknown_category', message: 'No such category' });
      } else if (status === 'archived') {
        errors.push({ path: 'categoryId', code: 'archived_category', message: 'The category is archived' });
      }
    }
    if (tagIds?.length && !(await this.tags.allExist(userId, tagIds))) {
      errors.push({ path: 'tagIds', code: 'unknown_tag', message: 'No such tag' });
    }
    if (errors.length > 0) {
      throw invalidFields(errors);
    }
  }
}
