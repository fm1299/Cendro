import { describe, expect, it } from 'vitest';
import type { z } from 'zod';

import {
  createExpenseSchema,
  expenseListQuerySchema,
  expenseSchema,
  updateExpenseSchema,
} from './expense.js';

const failedPaths = (schema: z.ZodType, value: unknown) =>
  schema.safeParse(value).error?.issues.map((issue) => issue.path.join('.'));

const id = (n: number) => `01890a5d-ac96-774b-bcce-${String(n).padStart(12, '0')}`;
const tagIds = (count: number) => Array.from({ length: count }, (_, index) => id(100 + index));

const create = {
  id: id(1),
  amountMinor: 450,
  currency: 'USD',
  occurredOn: '2026-06-15',
};

const expense = {
  ...create,
  fxRate: '1',
  fxSource: 'identity',
  amountDefaultMinor: 450,
  defaultCurrency: 'USD',
  categoryId: null,
  merchant: 'Blue Bottle',
  note: null,
  tagIds: [],
  receiptIds: [],
  source: 'manual',
  recurringRuleId: null,
  version: 7,
  createdAt: '2026-06-15T09:30:00Z',
  updatedAt: '2026-06-15T09:30:00.123Z',
  deletedAt: null,
};

describe('createExpenseSchema', () => {
  it('accepts the required fields alone and adds no defaults', () => {
    expect(createExpenseSchema.parse(create)).toEqual(create);
  });

  it('accepts every optional field', () => {
    const full = {
      ...create,
      categoryId: id(2),
      merchant: 'Blue Bottle',
      note: 'Flat white',
      tagIds: tagIds(10),
      fxRate: '0.9213',
      source: 'receipt',
      receiptId: id(3),
      suggestionId: id(4),
    };

    expect(createExpenseSchema.parse(full)).toEqual(full);
  });

  it('trims text and stores blank text as null', () => {
    expect(createExpenseSchema.parse({ ...create, merchant: '  Cafe ', note: '   ' })).toMatchObject({
      merchant: 'Cafe',
      note: null,
    });
    expect(createExpenseSchema.parse({ ...create, merchant: null })).toMatchObject({ merchant: null });
  });

  it.each([
    ['a negative amount', { amountMinor: -450 }, 'amountMinor'],
    ['a zero amount', { amountMinor: 0 }, 'amountMinor'],
    ['a float amount', { amountMinor: 4.5 }, 'amountMinor'],
    ['an unsafe amount', { amountMinor: Number.MAX_SAFE_INTEGER + 1 }, 'amountMinor'],
    ['an amount as text', { amountMinor: '450' }, 'amountMinor'],
    ['an unknown currency', { currency: 'ZZZ' }, 'currency'],
    ['a lower-case currency', { currency: 'usd' }, 'currency'],
    ['a date that does not exist', { occurredOn: '2026-02-30' }, 'occurredOn'],
    ['a timestamp as the date', { occurredOn: '2026-06-15T00:00:00Z' }, 'occurredOn'],
    ['an id that is not a UUID', { id: 'abc' }, 'id'],
    ['more than 10 tags', { tagIds: tagIds(11) }, 'tagIds'],
    ['a repeated tag', { tagIds: [id(2), id(2)] }, 'tagIds'],
    ['a bad tag id', { tagIds: [id(2), 'abc'] }, 'tagIds.1'],
    ['a long merchant', { merchant: 'a'.repeat(121) }, 'merchant'],
    ['a long note', { note: 'a'.repeat(1001) }, 'note'],
    ['a numeric FX rate', { fxRate: 0.9 }, 'fxRate'],
    ['a zero FX rate', { fxRate: '0' }, 'fxRate'],
    ['a server-only source', { source: 'recurring' }, 'source'],
  ])('rejects %s', (_name, change, path) => {
    expect(failedPaths(createExpenseSchema, { ...create, ...change })).toEqual([path]);
  });

  it('reports every missing field', () => {
    expect(failedPaths(createExpenseSchema, {})).toEqual(['id', 'amountMinor', 'currency', 'occurredOn']);
  });

  it('drops fields it does not know, such as userId', () => {
    expect(createExpenseSchema.parse({ ...create, userId: id(9) })).not.toHaveProperty('userId');
  });
});

describe('updateExpenseSchema', () => {
  it('needs only the expected version', () => {
    expect(updateExpenseSchema.parse({ expectedVersion: 3 })).toEqual({ expectedVersion: 3 });
    expect(failedPaths(updateExpenseSchema, { amountMinor: 100 })).toEqual(['expectedVersion']);
  });

  it('can clear nullable fields', () => {
    const change = { expectedVersion: 3, categoryId: null, merchant: null, note: null, tagIds: [] };

    expect(updateExpenseSchema.parse(change)).toEqual(change);
  });

  it('ignores the id and source, which cannot change', () => {
    expect(updateExpenseSchema.parse({ expectedVersion: 3, id: id(5), source: 'nl' })).toEqual({
      expectedVersion: 3,
    });
  });

  it('validates the fields it is given', () => {
    expect(failedPaths(updateExpenseSchema, { expectedVersion: 3, amountMinor: -1 })).toEqual([
      'amountMinor',
    ]);
  });
});

describe('expenseSchema', () => {
  it('accepts a stored expense', () => {
    expect(expenseSchema.parse(expense)).toEqual(expense);
  });

  it('allows a converted amount of zero', () => {
    expect(expenseSchema.safeParse({ ...expense, amountDefaultMinor: 0 }).success).toBe(true);
  });

  it.each([
    ['amountMinor', 4.5],
    ['amountDefaultMinor', -1],
    ['fxSource', 'guess'],
    ['createdAt', '2026-06-15T09:30:00+02:00'],
    ['categoryId', undefined],
  ])('rejects a bad %s', (field, value) => {
    expect(failedPaths(expenseSchema, { ...expense, [field]: value })).toEqual([field]);
  });
});

describe('expenseListQuerySchema', () => {
  it('applies defaults to an empty query', () => {
    expect(expenseListQuerySchema.parse({})).toEqual({ sort: 'occurredOn', order: 'desc', limit: 50 });
  });

  it('reads the text values of a query string', () => {
    const query = {
      from: '2026-01-01',
      to: '2026-01-31',
      categoryId: [id(1), 'none'],
      tagId: id(2),
      minAmount: '0',
      maxAmount: '10000',
      merchant: ' blue ',
      q: 'coffee',
      sort: 'amount',
      order: 'asc',
      limit: '100',
      cursor: 'eyJrIjoxfQ',
    };

    expect(expenseListQuerySchema.parse(query)).toEqual({
      ...query,
      tagId: [id(2)],
      minAmount: 0,
      maxAmount: 10_000,
      merchant: 'blue',
      limit: 100,
    });
  });

  it.each([
    ['from', 'yesterday'],
    ['categoryId', 'food'],
    ['tagId', 'none'],
    ['minAmount', '-1'],
    ['maxAmount', ''],
    ['maxAmount', '4.50'],
    ['sort', 'merchant'],
    ['limit', '0'],
    ['limit', '101'],
    ['cursor', 'not base64url!'],
    ['cursor', ''],
  ])('rejects %s=%j', (field, value) => {
    expect(failedPaths(expenseListQuerySchema, { [field]: value })?.[0]?.split('.')[0]).toBe(field);
  });
});
