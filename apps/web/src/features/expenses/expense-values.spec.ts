import type { Expense } from '@expenses/shared';
import { describe, expect, it } from 'vitest';

import type { Translate } from '@/lib/error-message';

import {
  buildCreateExpense,
  buildUpdateExpense,
  emptyExpenseValues,
  expenseResolver,
  expenseToValues,
  type ExpenseFormValues,
  NO_CATEGORY,
} from './expense-values';

const ID = '01890a5d-ac96-774b-bcce-b302099a8057';
const CATEGORY = '01890a5d-ac96-774b-bcce-b302099a8058';
const TAG = '01890a5d-ac96-774b-bcce-b302099a8059';

const context = { defaultCurrency: 'EUR', locale: 'en-US' };

/** Shows which key and values it was asked for. */
const t: Translate = (key, values) => (values ? `${key}:${JSON.stringify(values)}` : key);

const values = (overrides: Partial<ExpenseFormValues> = {}): ExpenseFormValues => ({
  ...emptyExpenseValues('EUR', '2026-06-15'),
  amount: '12.3',
  ...overrides,
});

const paths = (built: ReturnType<typeof buildCreateExpense>) =>
  built.success ? [] : built.issues.map(({ path }) => path);

const expense: Expense = {
  id: ID,
  amountMinor: 450,
  currency: 'EUR',
  fxRate: '1.0000000000',
  fxSource: 'identity',
  amountDefaultMinor: 450,
  defaultCurrency: 'EUR',
  occurredOn: '2026-06-15',
  categoryId: CATEGORY,
  merchant: 'Cafe',
  note: 'Morning',
  tagIds: [TAG],
  receiptIds: [],
  source: 'manual',
  recurringRuleId: null,
  version: 3,
  createdAt: '2026-06-15T09:30:00.000Z',
  updatedAt: '2026-06-15T09:30:00.000Z',
  deletedAt: null,
};

describe('emptyExpenseValues', () => {
  it('starts today, in the default currency, with no category', () => {
    expect(emptyExpenseValues('PEN', '2026-06-15')).toEqual({
      amount: '',
      currency: 'PEN',
      occurredOn: '2026-06-15',
      categoryId: NO_CATEGORY,
      merchant: '',
      note: '',
      tagIds: [],
      fxRate: '',
    });
  });
});

describe('buildCreateExpense', () => {
  it('reads 12.3 euros as 1230 minor units and a blank merchant and note as none', () => {
    const built = buildCreateExpense(values(), ID, context);

    expect(built).toEqual({
      success: true,
      data: {
        id: ID,
        amountMinor: 1230,
        currency: 'EUR',
        occurredOn: '2026-06-15',
        categoryId: null,
        merchant: null,
        note: null,
        tagIds: [],
      },
    });
  });

  it('carries the category, the tags and the text', () => {
    const built = buildCreateExpense(
      values({ categoryId: CATEGORY, tagIds: [TAG], merchant: '  Cafe  ', note: 'Morning' }),
      ID,
      context,
    );

    expect(built).toMatchObject({
      success: true,
      data: { categoryId: CATEGORY, tagIds: [TAG], merchant: 'Cafe', note: 'Morning' },
    });
  });

  it('asks for the amount when there is none', () => {
    const built = buildCreateExpense(values({ amount: '' }), ID, context);

    expect(paths(built)).toEqual(['amount']);
    expect(built.success || built.issues[0]?.message(t)).toBe('validation.required');
  });

  it.each([
    ['12.5', 'JPY', 'validation.amountDecimals'],
    ['1.005', 'EUR', 'validation.amountDecimals'],
    ['abc', 'EUR', 'validation.amountInvalid'],
    ['-3', 'EUR', 'validation.amountInvalid'],
    ['99999999999999999', 'EUR', 'validation.amountRange'],
  ])('refuses the amount %s in %s with %s', (amount, currency, message) => {
    const built = buildCreateExpense(values({ amount, currency, fxRate: '1' }), ID, context);

    expect(paths(built)).toEqual(['amount']);
    expect(built.success || built.issues[0]?.message(t)).toBe(message);
  });

  it('refuses an amount of nothing', () => {
    const built = buildCreateExpense(values({ amount: '0' }), ID, context);

    expect(paths(built)).toEqual(['amount']);
    expect(built.success || built.issues[0]?.message(t)).toBe('validation.amountPositive');
  });

  it('sends the rate for an amount in another currency, and not otherwise', () => {
    const foreign = buildCreateExpense(values({ currency: 'USD', fxRate: ' 0.92 ' }), ID, context);
    const withoutRate = buildCreateExpense(values({ currency: 'USD' }), ID, context);
    const sameCurrency = buildCreateExpense(values({ fxRate: '0.92' }), ID, context);

    expect(foreign).toMatchObject({ success: true, data: { currency: 'USD', fxRate: '0.92' } });
    expect(withoutRate).toMatchObject({ success: true });
    expect(withoutRate.success && 'fxRate' in withoutRate.data).toBe(false);
    expect(sameCurrency.success && 'fxRate' in sameCurrency.data).toBe(false);
  });

  it('points at the other fields that are not valid', () => {
    const built = buildCreateExpense(
      values({ occurredOn: '2026-02-30', note: 'x'.repeat(1001), currency: 'USD', fxRate: '0,9' }),
      ID,
      context,
    );

    expect(paths(built).sort()).toEqual(['fxRate', 'note', 'occurredOn']);
  });

  it('refuses more than ten tags', () => {
    const tagIds = Array.from(
      { length: 11 },
      (_, index) => `01890a5d-ac96-774b-bcce-b302099a80${10 + index}`,
    );

    const built = buildCreateExpense(values({ tagIds }), ID, context);

    expect(paths(built)).toEqual(['tagIds']);
    expect(built.success || built.issues[0]?.message(t)).toBe('validation.tooMany:{"max":10}');
  });

  it('reads the amount the way the language writes it', () => {
    const spanish = { defaultCurrency: 'EUR', locale: 'es-ES' };

    expect(buildCreateExpense(values({ amount: '12,3' }), ID, spanish)).toMatchObject({
      success: true,
      data: { amountMinor: 1230 },
    });
    expect(paths(buildCreateExpense(values({ amount: '12.3' }), ID, spanish))).toEqual(['amount']);
  });
});

describe('buildUpdateExpense', () => {
  const unchanged = () => expenseToValues(expense, 'en-US');

  it('names every field and the version the user was looking at', () => {
    const built = buildUpdateExpense({ ...unchanged(), merchant: '', amount: '5' }, expense, context);

    expect(built).toEqual({
      success: true,
      data: {
        amountMinor: 500,
        currency: 'EUR',
        occurredOn: '2026-06-15',
        categoryId: CATEGORY,
        merchant: null,
        note: 'Morning',
        tagIds: [TAG],
        expectedVersion: 3,
      },
    });
  });

  it('can take the category away', () => {
    const built = buildUpdateExpense({ ...unchanged(), categoryId: NO_CATEGORY }, expense, context);

    expect(built).toMatchObject({ success: true, data: { categoryId: null } });
  });

  describe('the rate of an expense in another currency', () => {
    const foreign: Expense = { ...expense, currency: 'USD', fxRate: '0.9200000000', fxSource: 'manual' };

    it('is left out while it is unchanged, so that the server keeps it', () => {
      const built = buildUpdateExpense(
        { ...expenseToValues(foreign, 'en-US'), amount: '9' },
        foreign,
        context,
      );

      expect(built.success && 'fxRate' in built.data).toBe(false);
    });

    it('is sent when the user changes it', () => {
      const built = buildUpdateExpense(
        { ...expenseToValues(foreign, 'en-US'), fxRate: '0.95' },
        foreign,
        context,
      );

      expect(built).toMatchObject({ success: true, data: { fxRate: '0.95' } });
    });

    it('is sent when the currency changes', () => {
      const built = buildUpdateExpense(
        { ...expenseToValues(foreign, 'en-US'), currency: 'GBP', fxRate: '0.92' },
        foreign,
        context,
      );

      expect(built).toMatchObject({ success: true, data: { currency: 'GBP', fxRate: '0.92' } });
    });

    it('is left out when the currency goes back to the default', () => {
      const built = buildUpdateExpense(
        { ...expenseToValues(foreign, 'en-US'), currency: 'EUR' },
        foreign,
        context,
      );

      expect(built.success && 'fxRate' in built.data).toBe(false);
    });
  });

  it('points at what is not valid', () => {
    const built = buildUpdateExpense({ ...unchanged(), amount: '', occurredOn: 'soon' }, expense, context);

    expect(built.success || built.issues.map(({ path }) => path).sort()).toEqual(['amount', 'occurredOn']);
  });
});

describe('expenseToValues', () => {
  it('writes the amount as it would be typed', () => {
    expect(expenseToValues(expense, 'en-US').amount).toBe('4.50');
    expect(expenseToValues(expense, 'es-ES').amount).toBe('4,50');
    expect(expenseToValues({ ...expense, amountMinor: 450, currency: 'JPY' }, 'en-US').amount).toBe('450');
    expect(expenseToValues({ ...expense, amountMinor: 1234, currency: 'KWD' }, 'en-US').amount).toBe('1.234');
  });

  it('reads back to the same request', () => {
    const built = buildUpdateExpense(expenseToValues(expense, 'en-US'), expense, context);

    expect(built).toMatchObject({ success: true, data: { amountMinor: 450 } });
  });

  it('shows no rate for an amount in the default currency, and the rate otherwise', () => {
    expect(expenseToValues(expense, 'en-US').fxRate).toBe('');
    expect(
      expenseToValues({ ...expense, currency: 'USD', fxRate: '0.9200000000', fxSource: 'table' }, 'en-US')
        .fxRate,
    ).toBe('0.9200000000');
  });

  it('shows no category as the choice for none', () => {
    expect(
      expenseToValues({ ...expense, categoryId: null, merchant: null, note: null }, 'en-US'),
    ).toMatchObject({
      categoryId: NO_CATEGORY,
      merchant: '',
      note: '',
    });
  });
});

describe('expenseResolver', () => {
  const resolver = expenseResolver<Record<string, unknown>>(
    (form) => buildCreateExpense(form, ID, context),
    t,
  );
  // The resolver takes the form's options, which it doesn't use.
  const resolve = async (form: ExpenseFormValues) => resolver(form, undefined, {} as never);

  it('lets a valid form through', async () => {
    const form = values();

    await expect(resolve(form)).resolves.toEqual({ values: form, errors: {} });
  });

  it('gives each field its translated message', async () => {
    const result = await resolve(values({ amount: '', note: 'x'.repeat(1001) }));

    expect(result.values).toEqual({});
    expect(result.errors).toEqual({
      amount: { type: 'invalid', message: 'validation.required' },
      note: { type: 'invalid', message: 'validation.tooLong:{"max":1000}' },
    });
  });
});
