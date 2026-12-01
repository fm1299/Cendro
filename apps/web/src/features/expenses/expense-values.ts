import {
  type CreateExpense,
  createExpenseSchema,
  type Expense,
  toDecimalString,
  type UpdateExpense,
  updateExpenseSchema,
} from '@expenses/shared';
import type { FieldErrors, FieldValues, Resolver } from 'react-hook-form';
import type { ZodError } from 'zod';

import type { Translate } from '@/lib/error-message';
import { decimalSeparatorFor } from '@/lib/format';
import { issueMessage } from '@/lib/form';
import { readMoneyText } from '@/components/money-input';

/** What the expense form holds: text and choices, which become an expense when it is submitted. */
export type ExpenseFormValues = {
  /** Typed by the user, in the expense's currency. */
  amount: string;
  currency: string;
  /** `YYYY-MM-DD`. */
  occurredOn: string;
  /** A category's id, or `none`. */
  categoryId: string;
  merchant: string;
  note: string;
  tagIds: string[];
  /** For an amount in another currency: how much of the default currency one unit is worth. */
  fxRate: string;
};

/** A select can't hold an empty value, so "no category" is a value of its own. */
export const NO_CATEGORY = 'none';

export function emptyExpenseValues(defaultCurrency: string, today: string): ExpenseFormValues {
  return {
    amount: '',
    currency: defaultCurrency,
    occurredOn: today,
    categoryId: NO_CATEGORY,
    merchant: '',
    note: '',
    tagIds: [],
    fxRate: '',
  };
}

/** The form's values for an existing expense, with the amount written the way the user's language writes it. */
export function expenseToValues(expense: Expense, locale: string): ExpenseFormValues {
  const amount = toDecimalString({ amountMinor: expense.amountMinor, currency: expense.currency });
  return {
    amount: amount.replace('.', decimalSeparatorFor(locale)),
    currency: expense.currency,
    occurredOn: expense.occurredOn,
    categoryId: expense.categoryId ?? NO_CATEGORY,
    merchant: expense.merchant ?? '',
    note: expense.note ?? '',
    tagIds: expense.tagIds,
    fxRate: expense.fxSource === 'identity' ? '' : expense.fxRate,
  };
}

export type FormIssue = { path: string; message: (t: Translate) => string };

export type Built<T> = { success: true; data: T } | { success: false; issues: FormIssue[] };

type Context = { defaultCurrency: string; locale: string };

const AMOUNT_MESSAGES = {
  invalid: 'validation.amountInvalid',
  too_many_decimals: 'validation.amountDecimals',
  out_of_range: 'validation.amountRange',
  empty: 'validation.required',
} as const;

/** The form's field for a field of the expense the schemas name. */
function fieldOf(path: PropertyKey[]): string {
  const [first, ...rest] = path.map(String);
  return [first === 'amountMinor' ? 'amount' : first, ...rest].join('.');
}

/** The expense's fields that the form's values stand for, checked against the shared schemas' own rules. */
function candidate(values: ExpenseFormValues, { defaultCurrency, locale }: Context) {
  const amount = readMoneyText(values.amount, values.currency, locale);
  const rate = values.fxRate.trim();
  return {
    amount,
    fields: {
      amountMinor: amount.amountMinor ?? undefined,
      currency: values.currency,
      occurredOn: values.occurredOn,
      categoryId: values.categoryId === NO_CATEGORY ? null : values.categoryId,
      merchant: values.merchant,
      note: values.note,
      tagIds: values.tagIds,
      // Only for another currency, and only when the user gave one: otherwise the server finds the rate.
      ...(values.currency !== defaultCurrency && rate !== '' && { fxRate: rate }),
    },
  };
}

function amountIssue(error: keyof typeof AMOUNT_MESSAGES | null): FormIssue[] {
  return [{ path: 'amount', message: (t) => t(AMOUNT_MESSAGES[error ?? 'empty']) }];
}

function toIssues(
  amountError: keyof typeof AMOUNT_MESSAGES | null,
  zodIssues: ZodError['issues'],
  hasAmount: boolean,
): FormIssue[] {
  const issues: FormIssue[] = hasAmount ? [] : amountIssue(amountError);
  for (const issue of zodIssues) {
    if (issue.path[0] === 'amountMinor') {
      // When there is none, or it can't be read, that has been said already. What is left is an amount of nothing.
      if (hasAmount) {
        issues.push({ path: 'amount', message: (t) => t('validation.amountPositive') });
      }
      continue;
    }
    issues.push({
      path: fieldOf(issue.path),
      message: (t) => issueMessage(t, issue),
    });
  }
  return issues;
}

/** The request that creates the expense, or what is wrong with the form. */
export function buildCreateExpense(
  values: ExpenseFormValues,
  id: string,
  context: Context,
): Built<CreateExpense> {
  const { amount, fields } = candidate(values, context);
  const parsed = createExpenseSchema.safeParse({ id, ...fields });
  if (parsed.success && amount.amountMinor !== null) {
    return { success: true, data: parsed.data };
  }
  return {
    success: false,
    issues: toIssues(amount.error, parsed.success ? [] : parsed.error.issues, amount.amountMinor !== null),
  };
}

/**
 * The request that changes an existing expense. It names every field, with the version the user was looking at.
 * A rate is sent only when it is new, because the server keeps the one an expense has while its currency stays.
 */
export function buildUpdateExpense(
  values: ExpenseFormValues,
  original: Expense,
  context: Context,
): Built<UpdateExpense> {
  const { amount, fields } = candidate(values, context);
  const { fxRate, ...rest } = fields;
  const rateChanged =
    fxRate !== undefined && (values.currency !== original.currency || fxRate !== original.fxRate);
  const parsed = updateExpenseSchema.safeParse({
    ...rest,
    ...(rateChanged && { fxRate }),
    expectedVersion: original.version,
  });
  if (parsed.success && amount.amountMinor !== null) {
    return { success: true, data: parsed.data };
  }
  return {
    success: false,
    issues: toIssues(amount.error, parsed.success ? [] : parsed.error.issues, amount.amountMinor !== null),
  };
}

/** Lets React Hook Form validate the form by turning its values into the request. */
export function expenseResolver<TValues extends FieldValues>(
  build: (values: ExpenseFormValues) => Built<unknown>,
  t: Translate,
): Resolver<TValues> {
  return (values) => {
    const built = build(values as unknown as ExpenseFormValues);
    if (built.success) {
      return { values, errors: {} };
    }
    const errors: Record<string, unknown> = {};
    for (const { path, message } of built.issues) {
      const [name = path, ...rest] = path.split('.');
      // Fields that are lists keep their errors by index, under the list's name.
      errors[name] ??= rest.length === 0 ? { type: 'invalid', message: message(t) } : { message: message(t) };
    }
    return { values: {}, errors: errors as FieldErrors<TValues> };
  };
}
