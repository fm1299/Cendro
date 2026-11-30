import type { FxSource } from '@expenses/shared';

/**
 * Which version last changed each field of an expense, so that sync can merge edits field by field
 * (ARCHITECTURE §4.2). The names are the API's.
 */
export const EXPENSE_FIELDS = [
  'amountMinor',
  'currency',
  'occurredOn',
  'categoryId',
  'merchant',
  'note',
  'tagIds',
  'fxRate',
] as const;

export type ExpenseField = (typeof EXPENSE_FIELDS)[number];

/** What an edit can change, including the parts of the conversion that count as `fxRate`. */
export type ExpenseValues = {
  amountMinor: number;
  currency: string;
  occurredOn: string;
  categoryId: string | null;
  merchant: string | null;
  note: string | null;
  tagIds: string[];
  fxRate: string;
  fxSource: FxSource;
  amountDefaultMinor: number;
  defaultCurrency: string;
};

export function sameIds(a: readonly string[], b: readonly string[]): boolean {
  const set = new Set(a);
  return set.size === new Set(b).size && b.every((id) => set.has(id));
}

function unchanged(field: ExpenseField, before: ExpenseValues, after: ExpenseValues): boolean {
  switch (field) {
    case 'tagIds':
      return sameIds(before.tagIds, after.tagIds);
    // The conversion is one thing: its rate, where it came from and what it produced.
    case 'fxRate':
      return (
        before.fxRate === after.fxRate &&
        before.fxSource === after.fxSource &&
        before.amountDefaultMinor === after.amountDefaultMinor &&
        before.defaultCurrency === after.defaultCurrency
      );
    default:
      return before[field] === after[field];
  }
}

export function changedFields(before: ExpenseValues, after: ExpenseValues): ExpenseField[] {
  return EXPENSE_FIELDS.filter((field) => !unchanged(field, before, after));
}

/** Records that `fields` changed in `version`. Other fields keep theirs. */
export function stampFields(
  previous: Record<string, number>,
  fields: readonly ExpenseField[],
  version: number,
): Record<string, number> {
  return { ...previous, ...Object.fromEntries(fields.map((field) => [field, version])) };
}
