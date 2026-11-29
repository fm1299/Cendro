import { z } from 'zod';

import { FIELD_LIMITS } from '../limits.js';
import { nameSchema, timestampSchema, uuidSchema, versionSchema } from './common.js';

export const tagSchema = z.object({
  id: uuidSchema,
  name: z.string(),
  version: versionSchema,
  updatedAt: timestampSchema,
  deletedAt: timestampSchema.nullable(),
});

export const createTagSchema = z.object({
  id: uuidSchema,
  name: nameSchema(FIELD_LIMITS.tagName),
});

export const updateTagSchema = createTagSchema
  .omit({ id: true })
  .partial()
  .extend({ expectedVersion: versionSchema });

export type Tag = z.infer<typeof tagSchema>;
export type CreateTag = z.infer<typeof createTagSchema>;
export type UpdateTag = z.infer<typeof updateTagSchema>;
