/**
 * Fixtures for the specs of the web app's server. It is named like a test so that the boundary rules treat it as
 * one, but has none of its own: vitest runs only `*.spec.ts`.
 */
import { NextRequest } from 'next/server';
import { vi } from 'vitest';

import type { ServerEnv } from './env';
import { ACCESS_COOKIE, REFRESH_COOKIE } from './session';

export const APP_ORIGIN = 'https://app.test';
export const BFF_SECRET = 'b'.repeat(32);

export const env: ServerEnv = {
  apiUrl: 'http://api.test',
  bffSecret: BFF_SECRET,
  appOrigin: APP_ORIGIN,
  trustedProxies: 1,
};

export const ME = {
  id: '01890a5d-ac96-774b-bcce-b302099a8057',
  email: 'ana@example.com',
  defaultCurrency: 'EUR',
  timeZone: 'Europe/Madrid',
  locale: 'en',
  aiEnabled: false,
  aiConsentAt: null,
  budgetThresholds: [80, 100],
  role: 'user',
  isDemo: false,
};

export const tokens = (suffix: string) => ({
  accessToken: `access-${suffix}`,
  accessTokenExpiresAt: '2030-06-15T09:45:00.000Z',
  refreshToken: `refresh-${suffix}`,
  refreshTokenExpiresAt: '2030-07-15T09:30:00.000Z',
});

export const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

export const problem = (status: number, code: string) =>
  new Response(JSON.stringify({ type: 'about:blank', title: code, status, code, requestId: 'upstream-id' }), {
    status,
    headers: { 'content-type': 'application/problem+json' },
  });

type Init = {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  cookies?: { access?: string; refresh?: string };
  /** Leaves out the headers that prove the request comes from the app's own scripts. */
  foreign?: boolean;
};

/** A request from the app's own scripts to `/api/...`, as a browser would send it. */
export function browserRequest(path: string, { method = 'GET', headers, body, cookies, foreign }: Init = {}) {
  const cookie = [
    cookies?.access && `${ACCESS_COOKIE}=${cookies.access}`,
    cookies?.refresh && `${REFRESH_COOKIE}=${cookies.refresh}`,
  ]
    .filter(Boolean)
    .join('; ');
  return new NextRequest(`${APP_ORIGIN}${path}`, {
    method,
    body: body ?? null,
    headers: {
      ...(foreign ? {} : { origin: APP_ORIGIN, 'x-requested-with': 'fetch' }),
      ...(body ? { 'content-type': 'application/json' } : {}),
      'x-forwarded-for': '203.0.113.7',
      'user-agent': 'TestBrowser/1.0',
      ...(cookie ? { cookie } : {}),
      ...headers,
    },
  });
}

/** Replaces `fetch` with one that answers with the given responses in turn. */
export function fakeApi(...responses: (Response | Error)[]) {
  const queue = [...responses];
  const fetchMock = vi.fn<typeof fetch>(() => {
    const next = queue.shift();
    if (!next) {
      return Promise.reject(new Error('No answer was queued'));
    }
    return next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

/** What the n-th call to the API looked like. */
export function upstreamCall(fetchMock: ReturnType<typeof fakeApi>, n = 0) {
  const [url, init] = fetchMock.mock.calls[n] ?? [];
  const headers = new Headers(init?.headers);
  const sent = init?.body;
  const text = sent instanceof ArrayBuffer ? new TextDecoder().decode(sent) : sent;
  let body: unknown = text ?? undefined;
  if (typeof text === 'string') {
    try {
      body = JSON.parse(text);
    } catch {
      // Left as the text it was sent as.
    }
  }
  return {
    url: url instanceof URL ? url.href : typeof url === 'string' ? url : (url?.url ?? ''),
    method: init?.method,
    headers,
    body,
  };
}

/** The values of the cookies a response sets. */
export function setCookies(response: Response): Record<string, string> {
  return Object.fromEntries(
    response.headers.getSetCookie().map((line) => {
      const [pair = ''] = line.split(';');
      const [name = '', ...value] = pair.split('=');
      return [name, value.join('=')];
    }),
  );
}
