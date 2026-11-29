import { describe, expect, it } from 'vitest';
import type { z } from 'zod';

import {
  categoryListQuerySchema,
  categorySchema,
  createCategorySchema,
  updateCategorySchema,
} from './category.js';

const failedPaths = (schema: z.ZodType, value: unknown) =>
  schema.safeParse(value).error?.issues.map((issue) => issue.path.join('.'));

const create = { id: '01890a5d-ac96-774b-bcce-b302099a8057', name: 'Groceries', color: '#1A9b5c' };

const category = {
  ...create,
  icon: null,
  defaultKey: 'groceries',
  archivedAt: null,
  version: 0,
  updatedAt: '2026-06-15T09:30:00Z',
  deletedAt: null,
};

describe('category schemas', () => {
  it('accepts a stored category and a new one', () => {
    expect(categorySchema.parse(category)).toEqual(category);
    expect(createCategorySchema.parse(create)).toEqual(create);
  });

  it('trims the name', () => {
    expect(createCategorySchema.parse({ ...create, name: ' Food ' }).name).toBe('Food');
  });

  it.each([
    ['name', '   '],
    ['name', 'a'.repeat(41)],
    ['color', 'red'],
    ['color', '#FFF'],
    ['icon', ''],
    ['icon', 'a'.repeat(65)],
    ['id', 'groceries'],
  ])('rejects %s=%j', (field, value) => {
    expect(failedPaths(createCategorySchema, { ...create, [field]: value })).toEqual([field]);
  });

  it('accepts an icon of 64 characters', () => {
    expect(createCategorySchema.safeParse({ ...create, icon: 'a'.repeat(64) }).success).toBe(true);
  });

  it('updates any field against an expected version', () => {
    expect(updateCategorySchema.parse({ icon: null, expectedVersion: 4 })).toEqual({
      icon: null,
      expectedVersion: 4,
    });
    expect(failedPaths(updateCategorySchema, { name: 'Food' })).toEqual(['expectedVersion']);
    expect(failedPaths(updateCategorySchema, { color: 'red', expectedVersion: 4 })).toEqual(['color']);
  });

  it('reads includeArchived from the query string', () => {
    expect(categoryListQuerySchema.parse({})).toEqual({ includeArchived: false });
    expect(categoryListQuerySchema.parse({ includeArchived: 'true' })).toEqual({ includeArchived: true });
    expect(categoryListQuerySchema.parse({ includeArchived: 'false' })).toEqual({ includeArchived: false });
    expect(failedPaths(categoryListQuerySchema, { includeArchived: '1' })).toEqual(['includeArchived']);
  });
});
