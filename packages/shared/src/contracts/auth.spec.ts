import { describe, expect, it } from 'vitest';
import type { z } from 'zod';

import {
  authResponseSchema,
  forgotPasswordRequestSchema,
  loginRequestSchema,
  refreshResponseSchema,
  refreshTokenRequestSchema,
  registerRequestSchema,
  resetPasswordRequestSchema,
  sessionResponseSchema,
} from './auth.js';

const failedPaths = (schema: z.ZodType, value: unknown) =>
  schema.safeParse(value).error?.issues.map((issue) => issue.path.join('.'));

const register = {
  email: 'ana@example.com',
  password: 'correct horse battery',
  defaultCurrency: 'CLP',
  timeZone: 'America/Santiago',
};

const tokens = {
  accessToken: 'access',
  accessTokenExpiresAt: '2026-06-15T09:45:00Z',
  refreshToken: 'refresh',
  refreshTokenExpiresAt: '2026-07-15T09:30:00Z',
};

const user = {
  id: '01890a5d-ac96-774b-bcce-b302099a8057',
  email: 'ana@example.com',
  defaultCurrency: 'CLP',
  timeZone: 'America/Santiago',
  locale: 'es',
  aiEnabled: false,
  aiConsentAt: null,
  budgetThresholds: [80, 100],
  role: 'user',
  isDemo: false,
};

describe('registerRequestSchema', () => {
  it('accepts a request with or without a locale', () => {
    expect(registerRequestSchema.parse(register)).toEqual(register);
    expect(registerRequestSchema.parse({ ...register, locale: 'es-CL' })).toHaveProperty('locale', 'es-CL');
  });

  it('trims the email', () => {
    expect(registerRequestSchema.parse({ ...register, email: ' ana@example.com ' }).email).toBe(
      'ana@example.com',
    );
  });

  it.each([
    ['email', 'not-an-email'],
    ['password', 'a'.repeat(11)],
    ['password', 'a'.repeat(129)],
    ['defaultCurrency', 'PESOS'],
    ['timeZone', '-04:00'],
    ['locale', '!!'],
  ])('rejects a bad %s', (field, value) => {
    expect(failedPaths(registerRequestSchema, { ...register, [field]: value })).toEqual([field]);
  });

  it.each([12, 128])('accepts a password of %i characters', (length) => {
    expect(registerRequestSchema.safeParse({ ...register, password: 'a'.repeat(length) }).success).toBe(true);
  });
});

describe('loginRequestSchema', () => {
  it('does not apply the minimum password length', () => {
    expect(loginRequestSchema.safeParse({ email: register.email, password: 'x' }).success).toBe(true);
  });

  it('caps the device info at 200 characters', () => {
    const login = { email: register.email, password: register.password };

    expect(loginRequestSchema.safeParse({ ...login, deviceInfo: 'a'.repeat(200) }).success).toBe(true);
    expect(failedPaths(loginRequestSchema, { ...login, deviceInfo: 'a'.repeat(201) })).toEqual([
      'deviceInfo',
    ]);
  });

  it('rejects an empty or oversized password', () => {
    expect(failedPaths(loginRequestSchema, { email: register.email, password: '' })).toEqual(['password']);
    expect(failedPaths(loginRequestSchema, { email: register.email, password: 'a'.repeat(129) })).toEqual([
      'password',
    ]);
  });
});

describe('token and password reset schemas', () => {
  it('accepts valid bodies', () => {
    expect(authResponseSchema.parse({ user, tokens })).toEqual({ user, tokens });
    expect(refreshResponseSchema.parse({ tokens })).toEqual({ tokens });
    expect(sessionResponseSchema.parse({ user })).toEqual({ user });
    expect(refreshTokenRequestSchema.safeParse({ refreshToken: 'refresh' }).success).toBe(true);
    expect(forgotPasswordRequestSchema.safeParse({ email: register.email }).success).toBe(true);
    expect(resetPasswordRequestSchema.safeParse({ token: 't', newPassword: register.password }).success).toBe(
      true,
    );
  });

  it('drops tokens from a session response', () => {
    expect(sessionResponseSchema.parse({ user, tokens })).toEqual({ user });
  });

  it('points at the bad field', () => {
    expect(failedPaths(refreshTokenRequestSchema, { refreshToken: '' })).toEqual(['refreshToken']);
    expect(failedPaths(resetPasswordRequestSchema, { token: 't', newPassword: 'short' })).toEqual([
      'newPassword',
    ]);
    expect(
      failedPaths(authResponseSchema, { user, tokens: { ...tokens, accessTokenExpiresAt: 'soon' } }),
    ).toEqual(['tokens.accessTokenExpiresAt']);
  });
});
