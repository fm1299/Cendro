import type { CategoryTotal, ReportSummary } from '@expenses/shared';

/** What the database adds up for one category, or for none. */
export type CategoryRow = { categoryId: string | null; totalMinor: number; count: number };

/** A share of the whole as a percentage with one decimal, in integers so that it is the same everywhere. */
export function percentOf(part: number, whole: number): number {
  if (whole === 0) {
    return 0;
  }
  const tenths = (BigInt(part) * 1000n + BigInt(whole) / 2n) / BigInt(whole);
  return Number(tenths) / 10;
}

/** The biggest first, and the same order every time for categories that came to the same. Uncategorized last. */
function bySize(a: CategoryRow, b: CategoryRow): number {
  if (a.totalMinor !== b.totalMinor) {
    return b.totalMinor - a.totalMinor;
  }
  if (a.categoryId === b.categoryId) {
    return 0;
  }
  if (a.categoryId === null || b.categoryId === null) {
    return a.categoryId === null ? 1 : -1;
  }
  return a.categoryId < b.categoryId ? -1 : 1;
}

export function buildSummary(month: string, currency: string, rows: readonly CategoryRow[]): ReportSummary {
  const totalMinor = rows.reduce((sum, row) => sum + row.totalMinor, 0);
  const count = rows.reduce((sum, row) => sum + row.count, 0);
  const byCategory: CategoryTotal[] = [...rows].sort(bySize).map((row) => ({
    categoryId: row.categoryId,
    totalMinor: row.totalMinor,
    count: row.count,
    pctOfTotal: percentOf(row.totalMinor, totalMinor),
  }));
  return { month, currency, totalMinor, count, byCategory };
}
