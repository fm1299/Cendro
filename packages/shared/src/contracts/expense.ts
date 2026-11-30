import { z } from 'zod';

import { FIELD_LIMITS } from '../limits.js';
import {
  amountMinorSchema,
  currencySchema,
  cursorQuerySchema,
  fxRateSchema,
  localDateSchema,
  nameSchema,
  optionalTextSchema,
  queryArraySchema,
  queryIntSchema,
  timestampSchema,
  uuidSchema,
  versionSchema,
} from './common.js';

export const fxSourceSchema = z.enum(['identity', 'table', 'manual']);

export const expenseSourceSchema = z.enum(['manual', 'receipt', 'nl', 'recurring', 'import', 'demo']);

const tagIdsSchema = z
  .array(uuidSchema)
  .max(FIELD_LIMITS.tagsPerExpense)
  .refine((ids) => new Set(ids).size === ids.length, 'Tags must not repeat');

export const expenseSchema = z.object({
  id: uuidSchema,
  amountMinor: amountMinorSchema,
  currency: currencySchema,
  fxRate: fxRateSchema,
  fxSource: fxSourceSchema,
  /** Can be 0: a very small foreign amount rounds down to nothing in the default currency. */
  amountDefaultMinor: z.int().nonnegative(),
  defaultCurrency: currencySchema,
  occurredOn: localDateSchema,
  categoryId: uuidSchema.nullable(),
  merchant: z.string().nullable(),
  note: z.string().nullable(),
  tagIds: z.array(uuidSchema),
  receiptIds: z.array(uuidSchema),
  source: expenseSourceSchema,
  recurringRuleId: uuidSchema.nullable(),
  version: versionSchema,
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
  deletedAt: timestampSchema.nullable(),
});

// No defaults here: they would also apply to the partial update shape and overwrite stored values.
export const createExpenseSchema = z.object({
  id: uuidSchema,
  amountMinor: amountMinorSchema,
  currency: currencySchema,
  occurredOn: localDateSchema,
  categoryId: uuidSchema.nullable().optional(),
  merchant: optionalTextSchema(FIELD_LIMITS.merchant).optional(),
  note: optionalTextSchema(FIELD_LIMITS.note).optional(),
  tagIds: tagIdsSchema.optional(),
  /** Allowed only when `currency` differs from the user's default, which the server checks. */
  fxRate: fxRateSchema.optional(),
  source: expenseSourceSchema.extract(['manual', 'receipt', 'nl']).optional(),
  /** Refused until receipts and suggestions exist. */
  receiptId: uuidSchema.optional(),
  suggestionId: uuidSchema.optional(),
});

export const updateExpenseSchema = createExpenseSchema
  .omit({ id: true, source: true })
  .partial()
  .extend({ expectedVersion: versionSchema });

/** The filters shared by the expense list and the CSV export. */
export const expenseFilterSchema = z.object({
  from: localDateSchema.optional(),
  to: localDateSchema.optional(),
  /** Any of these. `none` means uncategorized. */
  categoryId: queryArraySchema(z.union([uuidSchema, z.literal('none')])).optional(),
  /** All of these. */
  tagId: queryArraySchema(uuidSchema).optional(),
  /** Minor units of the default currency. */
  minAmount: queryIntSchema(0).optional(),
  maxAmount: queryIntSchema(0).optional(),
  merchant: nameSchema(FIELD_LIMITS.merchant).optional(),
  /** Words, or the starts of words, in the merchant or the note. */
  q: nameSchema(FIELD_LIMITS.searchQuery).optional(),
  sort: z.enum(['occurredOn', 'amount', 'createdAt']).default('occurredOn'),
  order: z.enum(['asc', 'desc']).default('desc'),
});

export const expenseListQuerySchema = expenseFilterSchema.extend(cursorQuerySchema.shape);

export type FxSource = z.infer<typeof fxSourceSchema>;
export type ExpenseSource = z.infer<typeof expenseSourceSchema>;
export type Expense = z.infer<typeof expenseSchema>;
export type CreateExpense = z.infer<typeof createExpenseSchema>;
export type UpdateExpense = z.infer<typeof updateExpenseSchema>;
export type ExpenseFilter = z.infer<typeof expenseFilterSchema>;
export type ExpenseListQuery = z.infer<typeof expenseListQuerySchema>;
