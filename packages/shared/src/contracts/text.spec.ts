import { describe, expect, it } from 'vitest';

import { loginRequestSchema } from './auth.js';
import { createCategorySchema } from './category.js';
import { uuidSchema } from './common.js';
import { createExpenseSchema, expenseListQuerySchema } from './expense.js';
import { createTagSchema } from './tag.js';

const ID = '01890a5d-ac96-774b-bcce-b302099a8057';
const expense = { id: ID, amountMinor: 450, currency: 'USD', occurredOn: '2026-06-15' };

describe('ids', () => {
  it('are lowercased', () => {
    expect(uuidSchema.parse(ID.toUpperCase())).toBe(ID);
  });

  it('count as repeated tags however they are cased', () => {
    const result = createExpenseSchema.safeParse({ ...expense, tagIds: [ID, ID.toUpperCase()] });

    expect(result.error?.issues.map((issue) => issue.path.join('.'))).toEqual(['tagIds']);
  });
});

describe('text', () => {
  const nul = 'a\0b';

  it.each([
    ['a tag name', createTagSchema, { id: ID, name: nul }, 'name'],
    ['a category icon', createCategorySchema, { id: ID, name: 'x', color: '#000000', icon: nul }, 'icon'],
    ['a merchant', createExpenseSchema, { ...expense, merchant: nul }, 'merchant'],
    ['a note', createExpenseSchema, { ...expense, note: nul }, 'note'],
    ['a search', expenseListQuerySchema, { q: nul }, 'q'],
    ['a merchant filter', expenseListQuerySchema, { merchant: nul }, 'merchant'],
    [
      'a device description',
      loginRequestSchema,
      { email: 'a@example.com', password: 'x', deviceInfo: nul },
      'deviceInfo',
    ],
  ])('rejects the NUL character in %s', (_name, schema, value, path) => {
    expect(schema.safeParse(value).error?.issues.map((issue) => issue.path.join('.'))).toEqual([path]);
  });

  it('limits the length of a search', () => {
    expect(expenseListQuerySchema.safeParse({ q: 'a'.repeat(200) }).success).toBe(true);
    expect(expenseListQuerySchema.safeParse({ q: 'a'.repeat(201) }).success).toBe(false);
  });
});
