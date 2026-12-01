import { NextRequest, NextResponse } from 'next/server';
import { describe, expect, it } from 'vitest';

import {
  ACCESS_COOKIE,
  clearSession,
  hasSession,
  readSession,
  REFRESH_COOKIE,
  writeSession,
} from './session';

const tokens = {
  accessToken: 'access-token',
  accessTokenExpiresAt: '2026-06-15T09:45:00.000Z',
  refreshToken: 'refresh-token',
  refreshTokenExpiresAt: '2026-07-15T09:30:00.000Z',
};

const requestWith = (cookie?: string) =>
  new NextRequest('https://app.test/dashboard', { headers: cookie ? { cookie } : {} });

describe('readSession', () => {
  it('reads both tokens', () => {
    const request = requestWith(`${ACCESS_COOKIE}=a; ${REFRESH_COOKIE}=r`);

    expect(readSession(request)).toEqual({ accessToken: 'a', refreshToken: 'r' });
  });

  it('reads a missing or empty cookie as null', () => {
    expect(readSession(requestWith())).toEqual({ accessToken: null, refreshToken: null });
    expect(readSession(requestWith(`${ACCESS_COOKIE}=; ${REFRESH_COOKIE}=r`))).toEqual({
      accessToken: null,
      refreshToken: 'r',
    });
  });

  it('ignores cookies without the prefix, which another site could have set', () => {
    expect(readSession(requestWith('at=a; rt=r'))).toEqual({ accessToken: null, refreshToken: null });
  });
});

describe('hasSession', () => {
  it.each([
    [`${ACCESS_COOKIE}=a`, true],
    [`${REFRESH_COOKIE}=r`, true],
    ['other=1', false],
    [undefined, false],
  ])('given %s is %s', (cookie, expected) => {
    expect(hasSession(requestWith(cookie))).toBe(expected);
  });
});

describe('writeSession', () => {
  it('sets cookies that scripts cannot read, that stay on this site, and that last as long as the tokens', () => {
    const response = NextResponse.json({});

    writeSession(response, tokens);

    expect(response.cookies.get(ACCESS_COOKIE)).toMatchObject({
      value: 'access-token',
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/',
      expires: new Date(tokens.accessTokenExpiresAt),
    });
    expect(response.cookies.get(REFRESH_COOKIE)).toMatchObject({
      value: 'refresh-token',
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/',
      expires: new Date(tokens.refreshTokenExpiresAt),
    });
  });

  it('sets no domain, which the __Host- prefix requires', () => {
    const response = NextResponse.json({});

    writeSession(response, tokens);

    expect(response.headers.getSetCookie().join('\n')).not.toMatch(/domain/i);
  });
});

describe('clearSession', () => {
  it('expires both cookies with the same attributes they were set with', () => {
    const response = NextResponse.json({});

    clearSession(response);

    for (const name of [ACCESS_COOKIE, REFRESH_COOKIE]) {
      expect(response.cookies.get(name)).toMatchObject({
        value: '',
        maxAge: 0,
        httpOnly: true,
        secure: true,
        path: '/',
      });
    }
  });
});
