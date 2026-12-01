import { z } from 'zod';

import { currencySchema, uuidSchema, yearMonthSchema } from './common.js';

export const reportSummaryQuerySchema = z.object({
  /** The month to report on, in the user's time zone. Defaults to the current one. */
  month: yearMonthSchema.optional(),
});

/** What one category (or none) came to in a month. */
export const categoryTotalSchema = z.object({
  /** Null for expenses without a category. */
  categoryId: uuidSchema.nullable(),
  /** In the user's default currency. */
  totalMinor: z.int().nonnegative(),
  count: z.int().positive(),
  /** Of the month's total, from 0 to 100 with one decimal. */
  pctOfTotal: z.number().min(0).max(100),
});

/** A month of spending, aggregated by the database over `amount_default_minor` (FR-REP-4). */
export const reportSummarySchema = z.object({
  month: yearMonthSchema,
  /** The user's default currency, which every amount is in. */
  currency: currencySchema,
  totalMinor: z.int().nonnegative(),
  count: z.int().nonnegative(),
  /** The biggest first. */
  byCategory: z.array(categoryTotalSchema),
});

export type ReportSummaryQuery = z.infer<typeof reportSummaryQuerySchema>;
export type CategoryTotal = z.infer<typeof categoryTotalSchema>;
export type ReportSummary = z.infer<typeof reportSummarySchema>;
