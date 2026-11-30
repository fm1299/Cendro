import { z } from 'zod';

import { FIELD_LIMITS } from '../limits.js';
import { nameSchema, textSchema, timestampSchema, uuidSchema, versionSchema } from './common.js';

/** `#RRGGBB` */
export const colorSchema = z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'Must be a colour as #RRGGBB');

export const categorySchema = z.object({
  id: uuidSchema,
  name: z.string(),
  color: colorSchema,
  icon: z.string().nullable(),
  defaultKey: z.string().nullable(),
  archivedAt: timestampSchema.nullable(),
  version: versionSchema,
  updatedAt: timestampSchema,
  deletedAt: timestampSchema.nullable(),
});

export const createCategorySchema = z.object({
  id: uuidSchema,
  name: nameSchema(FIELD_LIMITS.categoryName),
  color: colorSchema,
  icon: textSchema().min(1).max(FIELD_LIMITS.categoryIcon).nullable().optional(),
});

export const updateCategorySchema = createCategorySchema
  .omit({ id: true })
  .partial()
  .extend({ expectedVersion: versionSchema });

export const categoryListQuerySchema = z.object({
  includeArchived: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
});

export type Category = z.infer<typeof categorySchema>;
export type CreateCategory = z.infer<typeof createCategorySchema>;
export type UpdateCategory = z.infer<typeof updateCategorySchema>;
export type CategoryListQuery = z.infer<typeof categoryListQuerySchema>;
