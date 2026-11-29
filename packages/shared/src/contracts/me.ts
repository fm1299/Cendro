import { z } from 'zod';

import {
  currencySchema,
  currentPasswordSchema,
  localeSchema,
  timeZoneSchema,
  timestampSchema,
  uuidSchema,
} from './common.js';

export const userRoleSchema = z.enum(['user', 'admin']);

export const meSchema = z.object({
  id: uuidSchema,
  email: z.email(),
  defaultCurrency: currencySchema,
  timeZone: z.string(),
  locale: z.string(),
  aiEnabled: z.boolean(),
  aiConsentAt: timestampSchema.nullable(),
  budgetThresholds: z.array(z.int()),
  role: userRoleSchema,
  isDemo: z.boolean(),
});

/** Percentages of a budget that trigger an alert. */
export const budgetThresholdsSchema = z
  .array(z.int().positive())
  .min(1)
  .refine((values) => new Set(values).size === values.length, 'Thresholds must be different');

export const updateMeSchema = z.object({
  defaultCurrency: currencySchema.optional(),
  timeZone: timeZoneSchema.optional(),
  locale: localeSchema.optional(),
  budgetThresholds: budgetThresholdsSchema.optional(),
  aiEnabled: z.boolean().optional(),
  aiConsent: z.literal(true).optional(),
});

export const deleteAccountSchema = z.object({
  password: currentPasswordSchema,
});

export const registerPushTokenSchema = z.object({
  expoToken: z.string().min(1),
  platform: z.enum(['ios', 'android']),
});

export type UserRole = z.infer<typeof userRoleSchema>;
export type Me = z.infer<typeof meSchema>;
export type UpdateMe = z.infer<typeof updateMeSchema>;
export type DeleteAccount = z.infer<typeof deleteAccountSchema>;
export type RegisterPushToken = z.infer<typeof registerPushTokenSchema>;
