import { describe, expect, it } from 'vitest';

import { changedFields, EXPENSE_FIELDS, type ExpenseValues, sameIds, stampFields } from './field-versions';

const values: ExpenseValues = {
  amountMinor: 450,
  currency: 'USD',
  occurredOn: '2026-06-15',
  categoryId: null,
  merchant: 'Blue Bottle',
  note: null,
  tagIds: ['a', 'b'],
  fxRate: '3.75',
  fxSource: 'manual',
  amountDefaultMinor: 1688,
  defaultCurrency: 'PEN',
};

describe('changedFields', () => {
  it('finds nothing between equal values, whatever the tag order', () => {
    expect(changedFields(values, { ...values, tagIds: ['b', 'a'] })).toEqual([]);
  });

  it.each([
    [{ amountMinor: 451 }, ['amountMinor']],
    [{ currency: 'EUR' }, ['currency']],
    [{ occurredOn: '2026-06-16' }, ['occurredOn']],
    [{ categoryId: 'c' }, ['categoryId']],
    [{ merchant: null }, ['merchant']],
    [{ note: 'x' }, ['note']],
    [{ tagIds: ['a'] }, ['tagIds']],
    [{ tagIds: ['a', 'c'] }, ['tagIds']],
    [{ fxRate: '3.8' }, ['fxRate']],
    [{ fxSource: 'table' as const }, ['fxRate']],
    [{ amountDefaultMinor: 1700 }, ['fxRate']],
    [{ defaultCurrency: 'EUR' }, ['fxRate']],
  ])('names the field behind %j', (change, fields) => {
    expect(changedFields(values, { ...values, ...change })).toEqual(fields);
  });
});

describe('stampFields', () => {
  it('stamps every field of a new expense', () => {
    const stamped = stampFields({}, EXPENSE_FIELDS, 4);

    expect(Object.keys(stamped)).toEqual([...EXPENSE_FIELDS]);
    expect(new Set(Object.values(stamped))).toEqual(new Set([4]));
  });

  it('moves only the changed fields to the new version', () => {
    expect(stampFields({ note: 4, merchant: 4 }, ['note'], 9)).toEqual({ note: 9, merchant: 4 });
  });
});

describe('sameIds', () => {
  it('compares as sets', () => {
    expect(sameIds([], [])).toBe(true);
    expect(sameIds(['a'], ['a', 'b'])).toBe(false);
    expect(sameIds(['a', 'b'], ['a'])).toBe(false);
  });
});
