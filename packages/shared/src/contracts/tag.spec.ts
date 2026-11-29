import { describe, expect, it } from 'vitest';
import type { z } from 'zod';

import { createTagSchema, tagSchema, updateTagSchema } from './tag.js';

const failedPaths = (schema: z.ZodType, value: unknown) =>
  schema.safeParse(value).error?.issues.map((issue) => issue.path.join('.'));

const create = { id: '01890a5d-ac96-774b-bcce-b302099a8057', name: 'travel' };

describe('tag schemas', () => {
  it('accepts a stored tag and a new one', () => {
    const tag = { ...create, version: 2, updatedAt: '2026-06-15T09:30:00Z', deletedAt: null };

    expect(tagSchema.parse(tag)).toEqual(tag);
    expect(createTagSchema.parse(create)).toEqual(create);
  });

  it.each(['', '  ', 'a'.repeat(31)])('rejects the name %j', (name) => {
    expect(failedPaths(createTagSchema, { ...create, name })).toEqual(['name']);
  });

  it('renames against an expected version', () => {
    expect(updateTagSchema.parse({ name: 'work', expectedVersion: 2 })).toEqual({
      name: 'work',
      expectedVersion: 2,
    });
    expect(failedPaths(updateTagSchema, { name: 'work', expectedVersion: -1 })).toEqual(['expectedVersion']);
  });
});
