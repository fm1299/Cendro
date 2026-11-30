import { Logger } from '@nestjs/common';
import { v7 as uuidv7 } from 'uuid';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AppError } from '../../common/errors/app-error';
import type { Env } from '../../config/env.schema';
import type { UserAccount, UsersService } from '../users';
import { AuthService } from './auth.service';
import { PasswordService } from './password.service';
import type { LockedSessions, RefreshTokenRecord, RefreshTokenRepository } from './refresh-token.repository';
import { TokenService } from './token.service';

const PASSWORD = 'correct horse battery';
const DAY_MS = 24 * 60 * 60 * 1000;

/** The two repositories, in memory. */
function fakes() {
  const accounts: UserAccount[] = [];
  const tokens: RefreshTokenRecord[] = [];

  const users = {
    create: (values: Pick<UserAccount, 'email' | 'passwordHash' | 'defaultCurrency' | 'timeZone'>) => {
      if (accounts.some((account) => account.email === values.email)) {
        return Promise.reject(new AppError('EMAIL_TAKEN'));
      }
      const account: UserAccount = {
        id: uuidv7(),
        role: 'user',
        status: 'active',
        locale: 'en',
        aiEnabled: false,
        aiConsentAt: null,
        budgetThresholds: [80, 100],
        isDemo: false,
        ...values,
      };
      accounts.push(account);
      return Promise.resolve(account);
    },
    findById: (id: string) => Promise.resolve(accounts.find((account) => account.id === id) ?? null),
    findByEmail: (email: string) =>
      Promise.resolve(accounts.find((account) => account.email === email) ?? null),
  };

  const add = (token: Pick<RefreshTokenRecord, 'userId' | 'familyId' | 'tokenHash' | 'expiresAt'>) => {
    const record = { id: uuidv7(), deviceInfo: null, revokedAt: null, replacedById: null, ...token };
    tokens.push(record);
    return record;
  };
  const sessions: LockedSessions = {
    findById: (userId, id) =>
      Promise.resolve(tokens.find((token) => token.userId === userId && token.id === id) ?? null),
    rotate: (userId, current, next, now) => {
      const successor = add({ userId, familyId: current.familyId, ...next });
      Object.assign(current, { revokedAt: now, replacedById: successor.id });
      return Promise.resolve();
    },
    revokeFamily: (userId, familyId, now) => {
      for (const token of tokens) {
        if (token.userId === userId && token.familyId === familyId) {
          token.revokedAt ??= now;
        }
      }
      return Promise.resolve();
    },
  };
  const repository = {
    create: (userId: string, token: Omit<RefreshTokenRecord, 'id' | 'userId'>) => {
      add({ userId, ...token });
      return Promise.resolve();
    },
    withLock: <T>(
      hash: string,
      work: (token: RefreshTokenRecord | null, locked: LockedSessions) => Promise<T>,
    ) => work(tokens.find((token) => token.tokenHash === hash) ?? null, sessions),
  };

  return { accounts, tokens, users, repository };
}

describe('AuthService', () => {
  let store: ReturnType<typeof fakes>;
  let tokenService: TokenService;
  let auth: AuthService;

  const passwords = new PasswordService();
  const registration = {
    email: 'ana@example.com',
    password: PASSWORD,
    defaultCurrency: 'PEN',
    timeZone: 'America/Lima',
  };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-03-01T12:00:00.000Z') });
    store = fakes();
    tokenService = new TokenService({ JWT_SECRET: 'a'.repeat(32) } as Env);
    auth = new AuthService(
      store.users as unknown as UsersService,
      passwords,
      tokenService,
      store.repository as unknown as RefreshTokenRepository,
    );
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const later = (ms: number) => vi.setSystemTime(Date.now() + ms);
  const rejectsWith = (promise: Promise<unknown>, code: string) =>
    expect(promise).rejects.toMatchObject({ code });
  const active = () => store.tokens.filter((token) => token.revokedAt === null);

  describe('register', () => {
    it('returns the profile and tokens, and stores neither the password nor the refresh token', async () => {
      const { user, tokens } = await auth.register(registration);

      expect(user).toMatchObject({ email: 'ana@example.com', defaultCurrency: 'PEN', role: 'user' });
      expect(user).not.toHaveProperty('passwordHash');
      expect(await tokenService.verifyAccessToken(tokens.accessToken)).toMatchObject({ id: user.id });
      expect(tokens.accessTokenExpiresAt).toBe('2026-03-01T12:15:00.000Z');
      expect(tokens.refreshTokenExpiresAt).toBe('2026-03-31T12:00:00.000Z');
      expect(store.accounts[0]?.passwordHash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
      expect(JSON.stringify(store)).not.toContain(PASSWORD);
      expect(JSON.stringify(store.tokens)).not.toContain(tokens.refreshToken);
    });

    it('refuses a common password', async () => {
      await expect(auth.register({ ...registration, password: 'Password1234' })).rejects.toMatchObject({
        code: 'VALIDATION_FAILED',
        errors: [{ path: 'password', code: 'common_password' }],
      });
      expect(store.accounts).toEqual([]);
    });

    it('refuses an email that is taken', async () => {
      await auth.register(registration);

      await rejectsWith(auth.register(registration), 'EMAIL_TAKEN');
    });
  });

  describe('login', () => {
    beforeEach(() => auth.register(registration));

    it('starts a separate session with the device’s description', async () => {
      const { tokens } = await auth.login({ ...registration, deviceInfo: 'Pixel 9' });

      expect(tokens.refreshToken).toBeTruthy();
      expect(new Set(store.tokens.map((token) => token.familyId)).size).toBe(2);
      expect(store.tokens.at(-1)?.deviceInfo).toBe('Pixel 9');
    });

    it.each([
      ['a wrong password', { email: registration.email, password: 'wrong password!' }],
      ['an unknown email', { email: 'nobody@example.com', password: PASSWORD }],
    ])('answers %s with INVALID_CREDENTIALS', async (_name, input) => {
      await rejectsWith(auth.login(input), 'INVALID_CREDENTIALS');
    });

    it('verifies a password even for an unknown email, so that both take as long', async () => {
      const verify = vi.spyOn(passwords, 'verify');

      await rejectsWith(
        auth.login({ email: 'nobody@example.com', password: PASSWORD }),
        'INVALID_CREDENTIALS',
      );

      expect(verify).toHaveBeenCalledWith(null, PASSWORD);
    });

    it('says an account is disabled only to someone with the password', async () => {
      Object.assign(store.accounts[0] ?? {}, { status: 'disabled' });

      await rejectsWith(auth.login(registration), 'ACCOUNT_DISABLED');
      await rejectsWith(auth.login({ ...registration, password: 'wrong password!' }), 'INVALID_CREDENTIALS');
    });
  });

  describe('refresh', () => {
    let first: string;

    beforeEach(async () => {
      vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
      first = (await auth.register(registration)).tokens.refreshToken;
    });

    it('rotates the token within its family', async () => {
      later(DAY_MS);
      const second = await auth.refresh(first);

      expect(second.refreshToken).not.toBe(first);
      expect(second.refreshTokenExpiresAt).toBe('2026-04-01T12:00:00.000Z');
      expect(active()).toHaveLength(1);
      expect(new Set(store.tokens.map((token) => token.familyId)).size).toBe(1);
    });

    it('gives a repeat within the grace window the same replacement', async () => {
      const second = await auth.refresh(first);
      later(30_000);
      const repeat = await auth.refresh(first);

      expect(repeat.refreshToken).toBe(second.refreshToken);
      expect(repeat.refreshTokenExpiresAt).toBe(second.refreshTokenExpiresAt);
      expect(store.tokens).toHaveLength(2);
    });

    it('revokes the family when a used token returns after the grace window', async () => {
      const second = await auth.refresh(first);
      later(30_001);

      await rejectsWith(auth.refresh(first), 'UNAUTHENTICATED');
      expect(active()).toEqual([]);
      await rejectsWith(auth.refresh(second.refreshToken), 'UNAUTHENTICATED');
    });

    it('leaves other sessions alone when it revokes one', async () => {
      const other = (await auth.login(registration)).tokens.refreshToken;
      await auth.refresh(first);
      later(31_000);
      await rejectsWith(auth.refresh(first), 'UNAUTHENTICATED');

      await expect(auth.refresh(other)).resolves.toHaveProperty('refreshToken');
    });

    it('does not replay a replacement that has itself been used', async () => {
      const second = await auth.refresh(first);
      await auth.refresh(second.refreshToken);

      await rejectsWith(auth.refresh(first), 'UNAUTHENTICATED');
      // Within the window it is a slow request rather than theft, so the session survives.
      expect(active()).toHaveLength(1);
    });

    it('refuses an expired token', async () => {
      later(30 * DAY_MS);

      await rejectsWith(auth.refresh(first), 'UNAUTHENTICATED');
    });

    it('refuses a token it never issued', async () => {
      await rejectsWith(auth.refresh('made-up'), 'UNAUTHENTICATED');
    });

    it('ends the session of a disabled account', async () => {
      Object.assign(store.accounts[0] ?? {}, { status: 'disabled' });

      await rejectsWith(auth.refresh(first), 'UNAUTHENTICATED');
      expect(active()).toEqual([]);
    });
  });

  describe('logout', () => {
    let userId: string;
    let first: string;

    beforeEach(async () => {
      const session = await auth.register(registration);
      userId = session.user.id;
      first = session.tokens.refreshToken;
    });

    it('revokes the session, even when given a token that was already rotated', async () => {
      const second = await auth.refresh(first);
      await auth.logout(userId, first);

      expect(active()).toEqual([]);
      await rejectsWith(auth.refresh(second.refreshToken), 'UNAUTHENTICATED');
      // Nor does the grace window bring a signed-out session back.
      await rejectsWith(auth.refresh(first), 'UNAUTHENTICATED');
    });

    it('does nothing to another user’s session', async () => {
      await auth.logout(uuidv7(), first);

      await expect(auth.refresh(first)).resolves.toHaveProperty('refreshToken');
    });

    it('accepts a token it doesn’t know', async () => {
      await expect(auth.logout(userId, 'made-up')).resolves.toBeUndefined();
    });
  });
});
