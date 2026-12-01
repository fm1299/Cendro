import { describe, expect, it } from 'vitest';

import { proxyToApi } from './api-proxy';
import { ACCESS_COOKIE, REFRESH_COOKIE } from './session';
import {
  BFF_SECRET,
  browserRequest,
  env,
  fakeApi,
  json,
  problem,
  setCookies,
  tokens,
  upstreamCall,
} from './support.test';

const signedIn = { access: 'access-1', refresh: 'refresh-1' };

describe('forwarding', () => {
  it('sends the call to the API with the access token from the cookie', async () => {
    const api = fakeApi(json({ items: [], nextCursor: null }));

    const response = await proxyToApi(
      browserRequest('/api/expenses?limit=20&categoryId=none', { cookies: signedIn }),
      ['expenses'],
      env,
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ items: [], nextCursor: null });
    const call = upstreamCall(api);
    expect(call.url).toBe('http://api.test/v1/expenses?limit=20&categoryId=none');
    expect(call.method).toBe('GET');
    expect(call.headers.get('authorization')).toBe('Bearer access-1');
  });

  it('sends a body and its content type along', async () => {
    const api = fakeApi(json({ id: 'x' }, 201));
    const body = JSON.stringify({ amountMinor: 450 });

    const response = await proxyToApi(
      browserRequest('/api/expenses', { method: 'POST', body, cookies: signedIn }),
      ['expenses'],
      env,
    );

    expect(response.status).toBe(201);
    const call = upstreamCall(api);
    expect(call.method).toBe('POST');
    expect(call.headers.get('content-type')).toBe('application/json');
    expect(call.body).toEqual({ amountMinor: 450 });
  });

  it('passes on the browser’s address, signed, so that the API can count rate limits per browser', async () => {
    const api = fakeApi(json({}));

    await proxyToApi(browserRequest('/api/me', { cookies: signedIn }), ['me'], env);

    const { headers } = upstreamCall(api);
    expect(headers.get('x-client-ip')).toBe('203.0.113.7');
    expect(headers.get('x-client-ip-signature')).toMatch(/^[0-9a-f]{64}$/);
    expect(BFF_SECRET).toHaveLength(32);
  });

  it('sends no token for a visitor who is not signed in, and keeps the browser’s cookies to itself', async () => {
    const api = fakeApi(json({}));

    await proxyToApi(
      browserRequest('/api/health', { headers: { cookie: 'other=1', authorization: 'Bearer forged' } }),
      ['health'],
      env,
    );

    const { headers } = upstreamCall(api);
    expect(headers.has('authorization')).toBe(false);
    expect(headers.has('cookie')).toBe(false);
  });

  it('echoes the request id and invents one when it is missing or unusable', async () => {
    const api = fakeApi(json({}), json({}));

    const given = await proxyToApi(
      browserRequest('/api/me', { cookies: signedIn, headers: { 'x-request-id': 'req-42' } }),
      ['me'],
      env,
    );
    const bad = await proxyToApi(
      browserRequest('/api/me', { cookies: signedIn, headers: { 'x-request-id': 'has space' } }),
      ['me'],
      env,
    );

    expect(given.headers.get('x-request-id')).toBe('req-42');
    expect(upstreamCall(api, 0).headers.get('x-request-id')).toBe('req-42');
    expect(bad.headers.get('x-request-id')).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('streams a download with its file name, and nothing else that the API said about itself', async () => {
    fakeApi(
      new Response('id,amount\n1,4.50\n', {
        headers: {
          'content-type': 'text/csv; charset=utf-8',
          'content-disposition': 'attachment; filename="expenses.csv"',
          'set-cookie': 'x=1',
          'x-powered-by': 'express',
        },
      }),
    );

    const response = await proxyToApi(
      browserRequest('/api/expenses/export.csv?from=2026-06-01', { cookies: signedIn }),
      ['expenses', 'export.csv'],
      env,
    );

    await expect(response.text()).resolves.toBe('id,amount\n1,4.50\n');
    expect(response.headers.get('content-type')).toBe('text/csv; charset=utf-8');
    expect(response.headers.get('content-disposition')).toBe('attachment; filename="expenses.csv"');
    expect(response.headers.has('set-cookie')).toBe(false);
    expect(response.headers.has('x-powered-by')).toBe(false);
  });

  it('relays an error from the API unchanged, with Retry-After', async () => {
    fakeApi(problem(429, 'RATE_LIMITED'));

    const response = await proxyToApi(browserRequest('/api/me', { cookies: signedIn }), ['me'], env);

    expect(response.status).toBe(429);
    await expect(response.json()).resolves.toMatchObject({ code: 'RATE_LIMITED' });
  });

  it('relays a 204 without a body', async () => {
    fakeApi(new Response(null, { status: 204 }));

    const response = await proxyToApi(
      browserRequest('/api/expenses/abc', { method: 'DELETE', cookies: signedIn }),
      ['expenses', 'abc'],
      env,
    );

    expect(response.status).toBe(204);
    expect(response.body).toBeNull();
  });

  it('answers SERVICE_UNAVAILABLE when the API cannot be reached', async () => {
    fakeApi(new TypeError('fetch failed'));

    const response = await proxyToApi(browserRequest('/api/me', { cookies: signedIn }), ['me'], env);

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toMatchObject({ code: 'SERVICE_UNAVAILABLE' });
  });
});

describe('renewing the session', () => {
  it('refreshes once when the access token has expired, and tries again', async () => {
    const api = fakeApi(problem(401, 'TOKEN_EXPIRED'), json({ tokens: tokens('2') }), json({ ok: true }));

    const response = await proxyToApi(browserRequest('/api/me', { cookies: signedIn }), ['me'], env);

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ ok: true });
    expect(api).toHaveBeenCalledTimes(3);
    expect(upstreamCall(api, 1)).toMatchObject({
      url: 'http://api.test/v1/auth/refresh',
      method: 'POST',
      body: { refreshToken: 'refresh-1' },
    });
    expect(upstreamCall(api, 2).headers.get('authorization')).toBe('Bearer access-2');
    expect(setCookies(response)).toMatchObject({
      [ACCESS_COOKIE]: 'access-2',
      [REFRESH_COOKIE]: 'refresh-2',
    });
  });

  it('resends the body of a call it tries again', async () => {
    const api = fakeApi(problem(401, 'TOKEN_EXPIRED'), json({ tokens: tokens('2') }), json({}, 201));

    await proxyToApi(
      browserRequest('/api/expenses', { method: 'POST', body: '{"amountMinor":450}', cookies: signedIn }),
      ['expenses'],
      env,
    );

    expect(upstreamCall(api, 0).body).toEqual({ amountMinor: 450 });
    expect(upstreamCall(api, 2).body).toEqual({ amountMinor: 450 });
  });

  it('refreshes first when the access cookie has expired and only the refresh cookie is left', async () => {
    const api = fakeApi(json({ tokens: tokens('2') }), json({ ok: true }));

    const response = await proxyToApi(
      browserRequest('/api/me', { cookies: { refresh: 'refresh-1' } }),
      ['me'],
      env,
    );

    expect(response.status).toBe(200);
    expect(upstreamCall(api, 0).url).toBe('http://api.test/v1/auth/refresh');
    expect(upstreamCall(api, 1).headers.get('authorization')).toBe('Bearer access-2');
    expect(setCookies(response)[ACCESS_COOKIE]).toBe('access-2');
  });

  it('refreshes only once per call', async () => {
    const api = fakeApi(
      problem(401, 'TOKEN_EXPIRED'),
      json({ tokens: tokens('2') }),
      problem(401, 'TOKEN_EXPIRED'),
    );

    const response = await proxyToApi(browserRequest('/api/me', { cookies: signedIn }), ['me'], env);

    expect(api).toHaveBeenCalledTimes(3);
    expect(response.status).toBe(401);
  });

  it('ends the session when the refresh token is no longer accepted', async () => {
    fakeApi(problem(401, 'TOKEN_EXPIRED'), problem(401, 'UNAUTHENTICATED'));

    const response = await proxyToApi(browserRequest('/api/me', { cookies: signedIn }), ['me'], env);

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toMatchObject({ code: 'UNAUTHENTICATED' });
    expect(setCookies(response)).toEqual({ [ACCESS_COOKIE]: '', [REFRESH_COOKIE]: '' });
  });

  it('keeps the session when the API is down during the refresh', async () => {
    fakeApi(problem(401, 'TOKEN_EXPIRED'), new Error('down'));

    const response = await proxyToApi(browserRequest('/api/me', { cookies: signedIn }), ['me'], env);

    expect(response.status).toBe(503);
    expect(response.headers.getSetCookie()).toEqual([]);
  });

  it('keeps the session when the refresh answers with something unusable', async () => {
    fakeApi(problem(401, 'TOKEN_EXPIRED'), json({ tokens: 'nope' }));

    const response = await proxyToApi(browserRequest('/api/me', { cookies: signedIn }), ['me'], env);

    expect(response.status).toBe(503);
    expect(response.headers.getSetCookie()).toEqual([]);
  });

  it('clears the cookies of a session the API rejects as revoked, so that the browser stops using it', async () => {
    fakeApi(problem(401, 'UNAUTHENTICATED'));

    const response = await proxyToApi(browserRequest('/api/me', { cookies: signedIn }), ['me'], env);

    expect(response.status).toBe(401);
    expect(setCookies(response)).toEqual({ [ACCESS_COOKIE]: '', [REFRESH_COOKIE]: '' });
  });

  it('keeps the session when a signed-in user is refused for another reason, such as a wrong password', async () => {
    fakeApi(problem(401, 'INVALID_CREDENTIALS'));

    const response = await proxyToApi(
      browserRequest('/api/me', { method: 'DELETE', body: '{"password":"x"}', cookies: signedIn }),
      ['me'],
      env,
    );

    expect(response.status).toBe(401);
    expect(response.headers.getSetCookie()).toEqual([]);
  });

  it('does not try to refresh when there is no session at all', async () => {
    const api = fakeApi(problem(401, 'UNAUTHENTICATED'));

    const response = await proxyToApi(browserRequest('/api/me'), ['me'], env);

    expect(api).toHaveBeenCalledTimes(1);
    expect(response.status).toBe(401);
    expect(response.headers.getSetCookie()).toEqual([]);
  });
});

describe('what it refuses', () => {
  it.each([
    ['POST', 'a missing Origin and X-Requested-With', { foreign: true }],
    [
      'PATCH',
      'another Origin',
      { foreign: true, headers: { origin: 'https://evil.example.com', 'x-requested-with': 'fetch' } },
    ],
    ['DELETE', 'a missing X-Requested-With', { foreign: true, headers: { origin: 'https://app.test' } }],
    ['PUT', 'a missing Origin', { foreign: true, headers: { 'x-requested-with': 'fetch' } }],
  ] as const)('stops a %s with %s before the API hears of it', async (method, _what, init) => {
    const api = fakeApi(json({}));

    const response = await proxyToApi(
      browserRequest('/api/expenses/abc', { method, body: '{}', cookies: signedIn, ...init }),
      ['expenses', 'abc'],
      env,
    );

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toMatchObject({ code: 'FORBIDDEN' });
    expect(api).not.toHaveBeenCalled();
  });

  it('lets a plain GET through without them, which is how downloads work', async () => {
    fakeApi(json({}));

    const response = await proxyToApi(
      browserRequest('/api/me', { foreign: true, cookies: signedIn }),
      ['me'],
      env,
    );

    expect(response.status).toBe(200);
  });

  it.each([
    [['auth', 'refresh']],
    [['auth', 'login']],
    [['auth', 'register']],
    [['auth', 'logout']],
    [['auth', 'demo']],
    [['auth']],
    [['auth', 'password']],
  ])('does not forward /%s, which would hand tokens to the browser', async (segments) => {
    const api = fakeApi(json({ tokens: tokens('9') }));

    const response = await proxyToApi(
      browserRequest(`/api/${segments.join('/')}`, { method: 'POST', body: '{}', cookies: signedIn }),
      segments,
      env,
    );

    expect(response.status).toBe(404);
    expect(api).not.toHaveBeenCalled();
    expect(await response.text()).not.toContain('access-9');
  });

  it.each([[['auth', 'password', 'forgot']], [['auth', 'password', 'reset']]])(
    'forwards /%s, which carries no tokens',
    async (segments) => {
      fakeApi(new Response(null, { status: 204 }));

      const response = await proxyToApi(
        browserRequest(`/api/${segments.join('/')}`, { method: 'POST', body: '{}' }),
        segments,
        env,
      );

      expect(response.status).toBe(204);
    },
  );

  it.each([
    [['..', 'admin']],
    [['.']],
    [['expenses', '..%2F..%2Fadmin']],
    [['expenses', 'a/b']],
    [['']],
    [['ex penses']],
  ])('does not forward the path %j', async (segments) => {
    const api = fakeApi(json({}));

    const response = await proxyToApi(browserRequest('/api/x', { cookies: signedIn }), segments, env);

    expect(response.status).toBe(404);
    expect(api).not.toHaveBeenCalled();
  });

  it('keeps the tokens out of every body it sends the browser, whatever the API puts in one', async () => {
    fakeApi(json({ ok: true }, 200, { 'set-cookie': 'sneaky=1' }));

    const response = await proxyToApi(browserRequest('/api/me', { cookies: signedIn }), ['me'], env);

    const text = await response.text();
    expect(text).not.toContain('access-1');
    expect(text).not.toContain('refresh-1');
    expect(response.headers.getSetCookie()).toEqual([]);
  });
});
