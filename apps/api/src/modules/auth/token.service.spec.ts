import { SignJWT } from 'jose';
import { v7 as uuidv7 } from 'uuid';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Env } from '../../config/env.schema';
import { TokenService } from './token.service';

const OLD = 'o'.repeat(32);
const NEW = 'n'.repeat(32);
const service = (secret: string, previous?: string) =>
  new TokenService({ JWT_SECRET: secret, JWT_SECRET_PREVIOUS: previous } as Env);

const user = { id: uuidv7(), role: 'admin' as const, isDemo: true };

const decode = (part: string) => JSON.parse(Buffer.from(part, 'base64url').toString()) as object;

describe('access tokens', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  const rejectsWith = (promise: Promise<unknown>, code: string) =>
    expect(promise).rejects.toMatchObject({ code });

  it('carries the user, role and demo flag for 15 minutes', async () => {
    const { token } = await service(NEW).issueAccessToken(user);
    const [header = '', payload = ''] = token.split('.');
    const claims = decode(payload) as { iat: number; exp: number };

    expect(decode(header)).toMatchObject({ alg: 'HS256', kid: expect.any(String) as string });
    expect(claims).toMatchObject({ sub: user.id, role: 'admin', demo: true });
    expect(claims.exp - claims.iat).toBe(900);
    expect(await service(NEW).verifyAccessToken(token)).toEqual(user);
  });

  it('says an expired token is expired', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { token } = await service(NEW).issueAccessToken(user);
    vi.setSystemTime(Date.now() + 901_000);

    await rejectsWith(service(NEW).verifyAccessToken(token), 'TOKEN_EXPIRED');
    // An expired token that was never genuine is only invalid.
    await rejectsWith(service(OLD).verifyAccessToken(token), 'UNAUTHENTICATED');
  });

  it('keeps accepting the previous secret while it is configured', async () => {
    const { token } = await service(OLD).issueAccessToken(user);

    expect(await service(NEW, OLD).verifyAccessToken(token)).toEqual(user);
    await rejectsWith(service(NEW).verifyAccessToken(token), 'UNAUTHENTICATED');
  });

  it.each([
    ['not a token', 'nonsense'],
    ['unsigned', `${Buffer.from('{"alg":"none"}').toString('base64url')}.e30.`],
  ])('refuses one that is %s', async (_name, token) => {
    await rejectsWith(service(NEW).verifyAccessToken(token), 'UNAUTHENTICATED');
  });

  it('refuses a genuine signature over unexpected claims', async () => {
    const genuine = await service(NEW).issueAccessToken(user);
    const [header = ''] = genuine.token.split('.');
    const forged = await new SignJWT({ role: 'root', demo: false })
      .setProtectedHeader(decode(header) as { alg: string; kid: string })
      .setSubject(user.id)
      .setExpirationTime('1m')
      .sign(new TextEncoder().encode(NEW));

    await rejectsWith(service(NEW).verifyAccessToken(forged), 'UNAUTHENTICATED');
  });
});

describe('refresh tokens', () => {
  it('are 256 random bits, stored as a SHA-256', () => {
    const token = service(NEW).newRefreshToken();

    expect(Buffer.from(token, 'base64url')).toHaveLength(32);
    expect(service(NEW).newRefreshToken()).not.toBe(token);
    expect(service(NEW).hashRefreshToken(token)).toMatch(/^[0-9a-f]{64}$/);
  });

  it('have a replacement that only the secret can derive', () => {
    const next = service(NEW).nextRefreshToken('token');

    expect(service(NEW).nextRefreshToken('token')).toBe(next);
    expect(service(OLD).nextRefreshToken('token')).not.toBe(next);
    expect(Buffer.from(next, 'base64url')).toHaveLength(32);
  });
});
