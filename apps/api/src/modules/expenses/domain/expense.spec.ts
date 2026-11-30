import { describe, expect, it } from 'vitest';

import { canonicalRate, isReplayOf, type StoredExpense, toExpense } from './expense';

const stored: StoredExpense = {
  id: '01890a5d-ac96-774b-bcce-b302099a8057',
  amountMinor: 450,
  currency: 'USD',
  fxRate: '3.7500000000',
  fxSource: 'manual',
  amountDefaultMinor: 1688,
  defaultCurrency: 'PEN',
  occurredOn: '2026-06-15',
  categoryId: null,
  merchant: 'Blue Bottle',
  note: null,
  source: 'manual',
  recurringRuleId: null,
  fieldVersions: {},
  version: 3,
  createdAt: new Date('2026-06-15T10:00:00Z'),
  updatedAt: new Date('2026-06-15T10:00:00Z'),
  deletedAt: null,
  tagIds: ['a'],
  linkedTagIds: ['a', 'deleted'],
};

const request = {
  id: stored.id,
  amountMinor: 450,
  currency: 'USD',
  occurredOn: '2026-06-15',
  merchant: 'Blue Bottle',
  tagIds: ['deleted', 'a'],
  fxRate: '03.750',
};

describe('canonicalRate', () => {
  it.each([
    ['1.0000000000', '1'],
    ['3.7500000000', '3.75'],
    ['0.0100000000', '0.01'],
    ['007', '7'],
    ['100', '100'],
  ])('writes %s as %s', (rate, canonical) => {
    expect(canonicalRate(rate)).toBe(canonical);
  });
});

describe('toExpense', () => {
  it('shows the visible tags and keeps server details out', () => {
    const expense = toExpense(stored);

    expect(expense).toMatchObject({ fxRate: '3.75', tagIds: ['a'], receiptIds: [] });
    expect(expense).not.toHaveProperty('linkedTagIds');
    expect(expense).not.toHaveProperty('fieldVersions');
  });
});

describe('isReplayOf', () => {
  it('recognises the request that made the expense', () => {
    expect(isReplayOf(stored, request)).toBe(true);
  });

  it.each([
    { amountMinor: 451 },
    { currency: 'EUR' },
    { occurredOn: '2026-06-16' },
    { categoryId: 'c' },
    { merchant: 'Other' },
    { note: 'x' },
    { source: 'nl' as const },
    { tagIds: ['a'] },
    { fxRate: '3.8' },
    { fxRate: undefined },
  ])('tells %j apart', (change) => {
    expect(isReplayOf(stored, { ...request, ...change })).toBe(false);
  });

  it('never matches a deleted expense', () => {
    expect(isReplayOf({ ...stored, deletedAt: new Date() }, request)).toBe(false);
  });

  it('matches a converted expense that sent no rate', () => {
    const identity = { ...stored, fxSource: 'identity' as const, fxRate: '1.0000000000' };

    expect(isReplayOf(identity, { ...request, fxRate: undefined })).toBe(true);
    expect(isReplayOf(identity, { ...request, fxRate: '1' })).toBe(false);
  });
});
