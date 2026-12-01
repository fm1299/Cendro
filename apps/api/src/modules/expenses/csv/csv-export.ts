import { type Expense, toDecimalString } from '@expenses/shared';

/** Excel reads a file as the local code page unless it starts with this mark, which garbles accents. */
const BYTE_ORDER_MARK = '﻿';

const LINE_END = '\r\n';

export const CSV_COLUMNS = [
  'id',
  'date',
  'amount',
  'currency',
  'amount_in_default_currency',
  'default_currency',
  'fx_rate',
  'category',
  'merchant',
  'note',
  'tags',
  'source',
] as const;

/** A spreadsheet reads a cell that starts with one of these as a formula, and runs it. */
const FORMULA_STARTS = /^[=+\-@\t\r]/;

/**
 * One cell of text. A cell that a spreadsheet would take for a formula gets a `'` in front, which makes it
 * text there (CSV injection). Commas, quotes and line breaks are quoted by RFC 4180.
 */
export function escapeCell(value: string): string {
  const safe = FORMULA_STARTS.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

export function csvLine(cells: readonly string[]): string {
  return cells.map(escapeCell).join(',') + LINE_END;
}

/** The names the export shows in place of ids. */
export type CsvLookups = {
  categoryName: (id: string) => string | undefined;
  tagName: (id: string) => string | undefined;
};

export function expenseCsvLine(expense: Expense, { categoryName, tagName }: CsvLookups): string {
  const tags = expense.tagIds.map((id) => tagName(id)).filter((name) => name !== undefined);
  const category = expense.categoryId === null ? undefined : categoryName(expense.categoryId);
  return csvLine([
    expense.id,
    expense.occurredOn,
    toDecimalString({ amountMinor: expense.amountMinor, currency: expense.currency }),
    expense.currency,
    toDecimalString({ amountMinor: expense.amountDefaultMinor, currency: expense.defaultCurrency }),
    expense.defaultCurrency,
    expense.fxRate,
    category ?? '',
    expense.merchant ?? '',
    expense.note ?? '',
    tags.join('; '),
    expense.source,
  ]);
}

/**
 * The file as it is written: one chunk of text for the header and then one for each page of expenses. A page
 * is asked for only when the one before it has been taken, so a large export never sits in memory.
 */
export async function* csvChunks(
  pages: AsyncIterable<readonly Expense[]>,
  lookups: CsvLookups,
): AsyncGenerator<string> {
  yield BYTE_ORDER_MARK + csvLine(CSV_COLUMNS);
  for await (const page of pages) {
    yield page.map((expense) => expenseCsvLine(expense, lookups)).join('');
  }
}
