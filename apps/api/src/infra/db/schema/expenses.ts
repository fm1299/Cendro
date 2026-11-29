import { type ExpenseSource, expenseSourceSchema, type FxSource, fxSourceSchema } from '@expenses/shared';
import { type SQL, sql } from 'drizzle-orm';
import {
  bigint,
  char,
  check,
  date,
  index,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  uuid,
} from 'drizzle-orm/pg-core';

import { categories } from './categories';
import { oneOf, syncColumns, tsvector } from './columns';
import { tags } from './tags';
import { users } from './users';

export const expenses = pgTable(
  'expenses',
  {
    id: uuid().primaryKey(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    amountMinor: bigint({ mode: 'number' }).notNull(),
    currency: char({ length: 3 }).notNull(),
    /** A decimal string in TypeScript too, never a number. */
    fxRate: numeric({ precision: 20, scale: 10 }).notNull(),
    fxSource: text().$type<FxSource>().notNull(),
    amountDefaultMinor: bigint({ mode: 'number' }).notNull(),
    defaultCurrency: char({ length: 3 }).notNull(),
    occurredOn: date({ mode: 'string' }).notNull(),
    /** Null means "Uncategorized", which is also what hard-deleting the category leaves behind. */
    categoryId: uuid().references(() => categories.id, { onDelete: 'set null' }),
    merchant: text(),
    merchantNormalized: text(),
    note: text(),
    source: text().$type<ExpenseSource>().notNull(),
    /** The foreign key is added with the `recurring_rules` table. */
    recurringRuleId: uuid(),
    /** `{ <field>: <version> }`, for field-level merges. */
    fieldVersions: jsonb().$type<Record<string, number>>().notNull(),
    searchTsv: tsvector().generatedAlwaysAs(
      (): SQL =>
        sql`to_tsvector('simple', coalesce(${expenses.merchant}, '') || ' ' || coalesce(${expenses.note}, ''))`,
    ),
    ...syncColumns(),
  },
  (table) => [
    check('expenses_amount_minor_check', sql`${table.amountMinor} > 0`),
    // Zero is possible: a tiny foreign amount can round down to nothing.
    check('expenses_amount_default_minor_check', sql`${table.amountDefaultMinor} >= 0`),
    check('expenses_fx_rate_check', sql`${table.fxRate} > 0`),
    check('expenses_fx_source_check', oneOf(table.fxSource, fxSourceSchema.options)),
    check('expenses_source_check', oneOf(table.source, expenseSourceSchema.options)),
    // `nullsFirst` is what a plain `ORDER BY … DESC` means, so that such a query can use the index.
    index('expenses_user_id_occurred_on_idx')
      .on(table.userId, table.occurredOn.desc().nullsFirst(), table.id.desc().nullsFirst())
      .where(sql`${table.deletedAt} IS NULL`),
    index('expenses_user_id_version_idx').on(table.userId, table.version),
    index('expenses_user_id_category_id_idx')
      .on(table.userId, table.categoryId, table.occurredOn)
      .where(sql`${table.deletedAt} IS NULL`),
    index('expenses_search_tsv_idx').using('gin', table.searchTsv),
    index('expenses_merchant_trgm_idx').using('gin', table.merchantNormalized.op('gin_trgm_ops')),
  ],
);

/** Has no `user_id`, so every query reaches it through an expense or tag filtered by user. */
export const expenseTags = pgTable(
  'expense_tags',
  {
    expenseId: uuid()
      .notNull()
      .references(() => expenses.id, { onDelete: 'cascade' }),
    tagId: uuid()
      .notNull()
      .references(() => tags.id, { onDelete: 'cascade' }),
  },
  (table) => [
    primaryKey({ columns: [table.expenseId, table.tagId] }),
    index('expense_tags_tag_id_idx').on(table.tagId),
  ],
);
