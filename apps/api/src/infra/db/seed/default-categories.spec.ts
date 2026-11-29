import { createCategorySchema } from '@expenses/shared';
import { describe, expect, it } from 'vitest';

import { DEFAULT_CATEGORIES } from './default-categories';

describe('DEFAULT_CATEGORIES', () => {
  it.each(DEFAULT_CATEGORIES)('$key could be created through the API', ({ name, color, icon }) => {
    const id = '01890a5d-ac96-774b-bcce-b302099a8057';

    expect(createCategorySchema.parse({ id, name, color, icon })).toEqual({ id, name, color, icon });
  });

  it('has no repeated key or name', () => {
    const keys = DEFAULT_CATEGORIES.map((category) => category.key);
    const names = DEFAULT_CATEGORIES.map((category) => category.name.toLowerCase());

    expect(new Set(keys).size).toBe(keys.length);
    expect(new Set(names).size).toBe(names.length);
  });
});
