import 'server-only';

import type { Tokens } from '@expenses/shared';
import type { NextResponse } from 'next/server';

/**
 * The tokens live in cookies the page's scripts can't read. The `__Host-` prefix makes browsers accept them
 * only over HTTPS (or localhost), for this exact host, and for the whole site.
 */
export const ACCESS_COOKIE = '__Host-at';
export const REFRESH_COOKIE = '__Host-rt';

type CookieReader = { cookies: { get: (name: string) => { value: string } | undefined } };

export type SessionTokens = { accessToken: string | null; refreshToken: string | null };

const nonEmpty = (value: string | undefined) => (value === '' ? null : (value ?? null));

export function readSession(request: CookieReader): SessionTokens {
  return {
    accessToken: nonEmpty(request.cookies.get(ACCESS_COOKIE)?.value),
    refreshToken: nonEmpty(request.cookies.get(REFRESH_COOKIE)?.value),
  };
}

/** Whether the browser has signed in, as far as can be told without asking the API. */
export function hasSession(request: CookieReader): boolean {
  const { accessToken, refreshToken } = readSession(request);
  return accessToken !== null || refreshToken !== null;
}

const COOKIE_ATTRIBUTES = { httpOnly: true, secure: true, sameSite: 'lax', path: '/' } as const;

/** Sets both cookies, each lasting as long as its token. */
export function writeSession(response: NextResponse, tokens: Tokens): void {
  response.cookies.set(ACCESS_COOKIE, tokens.accessToken, {
    ...COOKIE_ATTRIBUTES,
    expires: new Date(tokens.accessTokenExpiresAt),
  });
  response.cookies.set(REFRESH_COOKIE, tokens.refreshToken, {
    ...COOKIE_ATTRIBUTES,
    expires: new Date(tokens.refreshTokenExpiresAt),
  });
}

export function clearSession(response: NextResponse): void {
  for (const name of [ACCESS_COOKIE, REFRESH_COOKIE]) {
    response.cookies.set(name, '', { ...COOKIE_ATTRIBUTES, maxAge: 0 });
  }
}
