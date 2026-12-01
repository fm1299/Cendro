import { z } from 'zod';

import { FIELD_LIMITS } from '../limits.js';
import {
  currencySchema,
  currentPasswordSchema,
  emailSchema,
  localeSchema,
  passwordSchema,
  textSchema,
  timeZoneSchema,
  timestampSchema,
} from './common.js';
import { meSchema } from './me.js';

export const registerRequestSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  defaultCurrency: currencySchema,
  timeZone: timeZoneSchema,
  locale: localeSchema.optional(),
});

export const loginRequestSchema = z.object({
  email: emailSchema,
  password: currentPasswordSchema,
  deviceInfo: textSchema().max(FIELD_LIMITS.deviceInfo).optional(),
});

export const tokensSchema = z.object({
  accessToken: z.string().min(1),
  accessTokenExpiresAt: timestampSchema,
  refreshToken: z.string().min(1),
  refreshTokenExpiresAt: timestampSchema,
});

/** Returned by register, login and demo. */
export const authResponseSchema = z.object({
  user: meSchema,
  tokens: tokensSchema,
});

/** What the web app's server answers to a sign-in: the tokens stay in cookies and never reach the browser. */
export const sessionResponseSchema = z.object({
  user: meSchema,
});

/** The body of both refresh and logout. */
export const refreshTokenRequestSchema = z.object({
  refreshToken: z.string().min(1),
});

export const refreshResponseSchema = z.object({
  tokens: tokensSchema,
});

export const forgotPasswordRequestSchema = z.object({
  email: emailSchema,
});

export const resetPasswordRequestSchema = z.object({
  token: z.string().min(1),
  newPassword: passwordSchema,
});

export type RegisterRequest = z.infer<typeof registerRequestSchema>;
export type LoginRequest = z.infer<typeof loginRequestSchema>;
export type Tokens = z.infer<typeof tokensSchema>;
export type AuthResponse = z.infer<typeof authResponseSchema>;
export type SessionResponse = z.infer<typeof sessionResponseSchema>;
export type RefreshTokenRequest = z.infer<typeof refreshTokenRequestSchema>;
export type RefreshResponse = z.infer<typeof refreshResponseSchema>;
export type ForgotPasswordRequest = z.infer<typeof forgotPasswordRequestSchema>;
export type ResetPasswordRequest = z.infer<typeof resetPasswordRequestSchema>;
