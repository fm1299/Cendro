import type { CreateExpense, Expense, ExpenseSource, FxSource } from '@expenses/shared';

import { sameIds } from './field-versions';

export type ExpenseRecord = {
  id: string;
  amountMinor: number;
  currency: string;
  fxRate: string;
  fxSource: FxSource;
  amountDefaultMinor: number;
  defaultCurrency: string;
  occurredOn: string;
  categoryId: string | null;
  merchant: string | null;
  note: string | null;
  source: ExpenseSource;
  recurringRuleId: string | null;
  fieldVersions: Record<string, number>;
  version: number;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
};

export type StoredExpense = ExpenseRecord & {
  /** The tags the expense is shown with. */
  tagIds: string[];
  /** Every tag it is linked to, including deleted ones. */
  linkedTagIds: string[];
};

/** A decimal string without leading or trailing zeros: the database pads `"3.5"` to `"3.5000000000"`. */
export function canonicalRate(rate: string): string {
  const [integer = '', fraction = ''] = rate.split('.');
  const digits = integer.replace(/^0+(?=\d)/, '');
  const decimals = fraction.replace(/0+$/, '');
  return decimals ? `${digits}.${decimals}` : digits;
}

export function toExpense(stored: StoredExpense): Expense {
  return {
    id: stored.id,
    amountMinor: stored.amountMinor,
    currency: stored.currency,
    fxRate: canonicalRate(stored.fxRate),
    fxSource: stored.fxSource,
    amountDefaultMinor: stored.amountDefaultMinor,
    defaultCurrency: stored.defaultCurrency,
    occurredOn: stored.occurredOn,
    categoryId: stored.categoryId,
    merchant: stored.merchant,
    note: stored.note,
    tagIds: stored.tagIds,
    // Receipts don't exist yet.
    receiptIds: [],
    source: stored.source,
    recurringRuleId: stored.recurringRuleId,
    version: stored.version,
    createdAt: stored.createdAt.toISOString(),
    updatedAt: stored.updatedAt.toISOString(),
    deletedAt: stored.deletedAt?.toISOString() ?? null,
  };
}

/**
 * Whether a create request is the one that made this expense, being sent again. It compares what the client
 * sends, not what the server derived, so a later change of default currency or a deleted tag doesn't matter.
 */
export function isReplayOf(stored: StoredExpense, input: CreateExpense): boolean {
  const sameRate = input.fxRate
    ? stored.fxSource === 'manual' && canonicalRate(stored.fxRate) === canonicalRate(input.fxRate)
    : stored.fxSource !== 'manual';
  return (
    stored.deletedAt === null &&
    sameRate &&
    stored.amountMinor === input.amountMinor &&
    stored.currency === input.currency &&
    stored.occurredOn === input.occurredOn &&
    stored.categoryId === (input.categoryId ?? null) &&
    stored.merchant === (input.merchant ?? null) &&
    stored.note === (input.note ?? null) &&
    stored.source === (input.source ?? 'manual') &&
    sameIds(stored.linkedTagIds, input.tagIds ?? [])
  );
}
