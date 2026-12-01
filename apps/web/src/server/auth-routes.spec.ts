import { describe, expect, it } from 'vitest';

import { handleSignIn, handleSignOut } from './auth-routes';
import { ACCESS_COOKIE, REFRESH_COOKIE } from './session';
import {
  browserRequest,
  env,
  fakeApi,
  json,
  ME,
  problem,
  setCookies,
  tokens,
  upstreamCall,
} from './support.test';

const credentials = JSON.stringify({ email: 'ana@example.com', password: 'correct horse battery' });
const signedIn = { access: 'access-1', refresh: 'refresh-1' };

describe('handleSignIn', () => {
  it('puts the tokens in cookies and answers with the user only', async () => {
    fakeApi(json({ user: ME, tokens: tokens('1') }));

    const response = await handleSignIn(
      browserRequest('/api/auth/login', { method: 'POST', body: credentials }),
      '/auth/login',
      env,
    );

    expect(response.status).toBe(200);
    const text = await response.text();
    expect(JSON.parse(text)).toEqual({ user: ME });
    expect(text).not.toContain('access-1');
    expect(text).not.toContain('refresh-1');
    expect(setCookies(response)).toEqual({ [ACCESS_COOKIE]: 'access-1', [REFRESH_COOKIE]: 'refresh-1' });
  });

  it('sets cookies that scripts cannot read', async () => {
    fakeApi(json({ user: ME, tokens: tokens('1') }));

    const response = await handleSignIn(
      browserRequest('/api/auth/login', { method: 'POST', body: credentials }),
      '/auth/login',
      env,
    );

    for (const line of response.headers.getSetCookie()) {
      expect(line).toMatch(/HttpOnly/i);
      expect(line).toMatch(/Secure/i);
      expect(line).toMatch(/SameSite=lax/i);
      expect(line).toMatch(/Path=\//);
    }
  });

  it('keeps the status of a registration', async () => {
    fakeApi(json({ user: ME, tokens: tokens('1') }, 201));

    const response = await handleSignIn(
      browserRequest('/api/auth/register', { method: 'POST', body: credentials }),
      '/auth/register',
      env,
    );

    expect(response.status).toBe(201);
  });

  it('names the browser in the session and passes its address on', async () => {
    const api = fakeApi(json({ user: ME, tokens: tokens('1') }));

    await handleSignIn(
      browserRequest('/api/auth/login', { method: 'POST', body: credentials }),
      '/auth/login',
      env,
    );

    const call = upstreamCall(api);
    expect(call.url).toBe('http://api.test/v1/auth/login');
    expect(call.body).toEqual({
      email: 'ana@example.com',
      password: 'correct horse battery',
      deviceInfo: 'web: TestBrowser/1.0',
    });
    expect(call.headers.get('x-client-ip')).toBe('203.0.113.7');
  });

  it('keeps a device name the request gave, and passes on a body that is not an object as it is', async () => {
    const api = fakeApi(problem(422, 'VALIDATION_FAILED'), problem(422, 'VALIDATION_FAILED'));
    const named = JSON.stringify({ email: 'a@b.co', password: 'x', deviceInfo: 'My laptop' });

    await handleSignIn(
      browserRequest('/api/auth/login', { method: 'POST', body: named }),
      '/auth/login',
      env,
    );
    await handleSignIn(
      browserRequest('/api/auth/login', { method: 'POST', body: '[1]' }),
      '/auth/login',
      env,
    );

    expect(upstreamCall(api, 0).body).toMatchObject({ deviceInfo: 'My laptop' });
    expect(upstreamCall(api, 1).body).toEqual([1]);
  });

  it('passes malformed JSON on for the API to reject', async () => {
    const api = fakeApi(problem(400, 'MALFORMED_REQUEST'));

    const response = await handleSignIn(
      browserRequest('/api/auth/login', { method: 'POST', body: '{nope' }),
      '/auth/login',
      env,
    );

    expect(response.status).toBe(400);
    expect(upstreamCall(api).headers.get('content-type')).toBe('application/json');
  });

  it('starts a demo without a body', async () => {
    const api = fakeApi(json({ user: { ...ME, isDemo: true }, tokens: tokens('d') }, 201));

    const response = await handleSignIn(
      browserRequest('/api/auth/demo', { method: 'POST' }),
      '/auth/demo',
      env,
    );

    expect(response.status).toBe(201);
    expect(upstreamCall(api).url).toBe('http://api.test/v1/auth/demo');
    expect(setCookies(response)[ACCESS_COOKIE]).toBe('access-d');
  });

  it('relays a failed sign-in with no cookies', async () => {
    fakeApi(problem(401, 'INVALID_CREDENTIALS'));

    const response = await handleSignIn(
      browserRequest('/api/auth/login', { method: 'POST', body: credentials }),
      '/auth/login',
      env,
    );

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toMatchObject({ code: 'INVALID_CREDENTIALS' });
    expect(response.headers.getSetCookie()).toEqual([]);
  });

  it('answers INTERNAL, without cookies, when the API’s answer is not a session', async () => {
    fakeApi(json({ user: ME }));

    const response = await handleSignIn(
      browserRequest('/api/auth/login', { method: 'POST', body: credentials }),
      '/auth/login',
      env,
    );

    expect(response.status).toBe(500);
    expect(response.headers.getSetCookie()).toEqual([]);
  });

  it('answers SERVICE_UNAVAILABLE when the API cannot be reached', async () => {
    fakeApi(new Error('down'));

    const response = await handleSignIn(
      browserRequest('/api/auth/login', { method: 'POST', body: credentials }),
      '/auth/login',
      env,
    );

    expect(response.status).toBe(503);
  });

  it('refuses a request from another site', async () => {
    const api = fakeApi(json({ user: ME, tokens: tokens('1') }));

    const response = await handleSignIn(
      browserRequest('/api/auth/login', { method: 'POST', body: credentials, foreign: true }),
      '/auth/login',
      env,
    );

    expect(response.status).toBe(403);
    expect(api).not.toHaveBeenCalled();
  });
});

describe('handleSignOut', () => {
  it('ends the session at the API and clears the cookies', async () => {
    const api = fakeApi(new Response(null, { status: 204 }));

    const response = await handleSignOut(
      browserRequest('/api/auth/logout', { method: 'POST', cookies: signedIn }),
      env,
    );

    expect(response.status).toBe(204);
    expect(setCookies(response)).toEqual({ [ACCESS_COOKIE]: '', [REFRESH_COOKIE]: '' });
    expect(upstreamCall(api)).toMatchObject({
      url: 'http://api.test/v1/auth/logout',
      body: { refreshToken: 'refresh-1' },
    });
    expect(upstreamCall(api).headers.get('authorization')).toBe('Bearer access-1');
  });

  it('renews the session first when the access token has expired, so that the API can end it', async () => {
    const api = fakeApi(json({ tokens: tokens('2') }), new Response(null, { status: 204 }));

    const response = await handleSignOut(
      browserRequest('/api/auth/logout', { method: 'POST', cookies: { refresh: 'refresh-1' } }),
      env,
    );

    expect(response.status).toBe(204);
    expect(upstreamCall(api, 1).body).toEqual({ refreshToken: 'refresh-2' });
    expect(upstreamCall(api, 1).headers.get('authorization')).toBe('Bearer access-2');
  });

  it('renews the session and tries again when the API turns the access token down', async () => {
    const api = fakeApi(
      problem(401, 'TOKEN_EXPIRED'),
      json({ tokens: tokens('2') }),
      new Response(null, { status: 204 }),
    );

    await handleSignOut(browserRequest('/api/auth/logout', { method: 'POST', cookies: signedIn }), env);

    expect(api).toHaveBeenCalledTimes(3);
    expect(upstreamCall(api, 2).body).toEqual({ refreshToken: 'refresh-2' });
  });

  it('clears the cookies even when the API cannot be reached', async () => {
    fakeApi(new Error('down'), new Error('down'));

    const response = await handleSignOut(
      browserRequest('/api/auth/logout', { method: 'POST', cookies: signedIn }),
      env,
    );

    expect(response.status).toBe(204);
    expect(setCookies(response)).toEqual({ [ACCESS_COOKIE]: '', [REFRESH_COOKIE]: '' });
  });

  it('clears the cookies without calling the API when there is no session', async () => {
    const api = fakeApi();

    const response = await handleSignOut(browserRequest('/api/auth/logout', { method: 'POST' }), env);

    expect(response.status).toBe(204);
    expect(api).not.toHaveBeenCalled();
  });

  it('refuses a request from another site, so that nobody can be signed out from elsewhere', async () => {
    const api = fakeApi();

    const response = await handleSignOut(
      browserRequest('/api/auth/logout', { method: 'POST', cookies: signedIn, foreign: true }),
      env,
    );

    expect(response.status).toBe(403);
    expect(api).not.toHaveBeenCalled();
    expect(response.headers.getSetCookie()).toEqual([]);
  });
});
