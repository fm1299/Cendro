import { describe, expect, it } from 'vitest';
import type { z } from 'zod';

import { deleteAccountSchema, meSchema, registerPushTokenSchema, updateMeSchema } from './me.js';

const failedPaths = (schema: z.ZodType, value: unknown) =>
  schema.safeParse(value).error?.issues.map((issue) => issue.path.join('.'));

const me = {
  id: '01890a5d-ac96-774b-bcce-b302099a8057',
  email: 'ana@example.com',
  defaultCurrency: 'EUR',
  timeZone: 'Europe/Madrid',
  locale: 'es',
  aiEnabled: true,
  aiConsentAt: '2026-06-15T09:30:00Z',
  budgetThresholds: [80, 100],
  role: 'admin',
  isDemo: false,
};

describe('meSchema', () => {
  it('accepts a profile', () => {
    expect(meSchema.parse(me)).toEqual(me);
  });

  it('never lets a password hash through', () => {
    expect(meSchema.parse({ ...me, passwordHash: 'secret' })).not.toHaveProperty('passwordHash');
  });

  it('rejects an unknown role', () => {
    expect(failedPaths(meSchema, { ...me, role: 'root' })).toEqual(['role']);
  });
});

describe('updateMeSchema', () => {
  it('accepts an empty or full update', () => {
    const full = {
      defaultCurrency: 'JPY',
      timeZone: 'Asia/Tokyo',
      locale: 'ja-JP',
      budgetThresholds: [50, 90, 120],
      aiEnabled: true,
      aiConsent: true,
    };

    expect(updateMeSchema.parse({})).toEqual({});
    expect(updateMeSchema.parse(full)).toEqual(full);
  });

  it.each([
    [{ defaultCurrency: 'ZZZ' }, 'defaultCurrency'],
    [{ timeZone: 'Nowhere' }, 'timeZone'],
    [{ budgetThresholds: [] }, 'budgetThresholds'],
    [{ budgetThresholds: [80, 80] }, 'budgetThresholds'],
    [{ budgetThresholds: [0] }, 'budgetThresholds.0'],
    [{ budgetThresholds: [80.5] }, 'budgetThresholds.0'],
    [{ aiConsent: false }, 'aiConsent'],
  ])('rejects %j', (value, path) => {
    expect(failedPaths(updateMeSchema, value)).toEqual([path]);
  });
});

describe('account schemas', () => {
  it('validates account deletion and push tokens', () => {
    expect(deleteAccountSchema.safeParse({ password: 'x' }).success).toBe(true);
    expect(failedPaths(deleteAccountSchema, {})).toEqual(['password']);
    expect(registerPushTokenSchema.safeParse({ expoToken: 'token', platform: 'ios' }).success).toBe(true);
    expect(failedPaths(registerPushTokenSchema, { expoToken: '', platform: 'web' })).toEqual([
      'expoToken',
      'platform',
    ]);
  });
});
