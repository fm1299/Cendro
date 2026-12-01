import { describe, expect, it, vi } from 'vitest';

import { ApiError } from './api-error.js';
import { arrayOf, createHttpClient, type Parser } from './http.js';
import { callOf, emptyResponse, fakeFetch, jsonResponse, problemResponse, tokens } from '../test/support.js';

const anything: Parser<unknown> = { parse: (value) => value };
const numberParser: Parser<number> = {
  parse(value) {
    if (typeof value !== 'number') {
      throw new TypeError('not a number');
    }
    return value;
  },
};

describe('requests', () => {
  it('joins the base URL and the path, and serializes the query', async () => {
    const fetch = fakeFetch(jsonResponse({}));
    const http = createHttpClient({ baseUrl: 'https://api.test/v1/', fetch });

    await http.request(
      {
        method: 'GET',
        path: '/expenses',
        query: {
          limit: 20,
          merchant: 'Café & Co',
          categoryId: ['a', 'none'],
          skipped: undefined,
          flag: false,
        },
      },
      anything,
    );

    const { url, method, headers, body } = callOf(fetch);
    expect(url).toBe(
      'https://api.test/v1/expenses?limit=20&merchant=Caf%C3%A9+%26+Co&categoryId=a&categoryId=none&flag=false',
    );
    expect(method).toBe('GET');
    expect(headers.get('accept')).toBe('application/json');
    expect(headers.has('content-type')).toBe(false);
    expect(body).toBeUndefined();
  });

  it('sends a JSON body with its content type', async () => {
    const fetch = fakeFetch(jsonResponse({}));
    const http = createHttpClient({ baseUrl: '/api', fetch });

    await http.request({ method: 'POST', path: '/expenses', body: { amountMinor: 450 } }, anything);

    const { url, headers, body } = callOf(fetch);
    expect(url).toBe('/api/expenses');
    expect(headers.get('content-type')).toBe('application/json');
    expect(body).toEqual({ amountMinor: 450 });
  });

  it('asks for the headers on every request', async () => {
    const fetch = fakeFetch(jsonResponse({}), jsonResponse({}));
    let token = 'first';
    const http = createHttpClient({
      baseUrl: '/api',
      fetch,
      getHeaders: () => Promise.resolve({ authorization: `Bearer ${token}` }),
    });

    await http.request({ method: 'GET', path: '/me' }, anything);
    token = 'second';
    await http.request({ method: 'GET', path: '/me' }, anything);

    expect(callOf(fetch, 0).headers.get('authorization')).toBe('Bearer first');
    expect(callOf(fetch, 1).headers.get('authorization')).toBe('Bearer second');
  });

  it('uses the global fetch when none is given', async () => {
    const fetch = fakeFetch(emptyResponse());
    vi.stubGlobal('fetch', fetch);

    await createHttpClient({ baseUrl: '/api' }).send({ method: 'DELETE', path: '/expenses/1' });

    expect(callOf(fetch)).toMatchObject({ url: '/api/expenses/1', method: 'DELETE' });
  });

  it('passes the abort signal on', async () => {
    const fetch = fakeFetch(jsonResponse({}));
    const controller = new AbortController();

    await createHttpClient({ baseUrl: '/api', fetch }).request(
      { method: 'GET', path: '/me', signal: controller.signal },
      anything,
    );

    expect(fetch.mock.calls[0]?.[1]?.signal).toBe(controller.signal);
  });

  it('builds links for the browser', () => {
    const http = createHttpClient({ baseUrl: '/api/' });

    expect(http.url('/me/export')).toBe('/api/me/export');
    expect(http.url('/expenses/export.csv', { from: '2026-06-01' })).toBe(
      '/api/expenses/export.csv?from=2026-06-01',
    );
  });
});

describe('responses', () => {
  it('parses the body with the schema', async () => {
    const http = createHttpClient({ baseUrl: '/api', fetch: fakeFetch(jsonResponse(42)) });

    await expect(http.request({ method: 'GET', path: '/n' }, numberParser)).resolves.toBe(42);
  });

  it('treats a body that breaks the contract as INTERNAL', async () => {
    const http = createHttpClient({ baseUrl: '/api', fetch: fakeFetch(jsonResponse('forty-two')) });

    await expect(http.request({ method: 'GET', path: '/n' }, numberParser)).rejects.toMatchObject({
      status: 200,
      code: 'INTERNAL',
    });
  });

  it('treats a body that is not JSON as INTERNAL', async () => {
    const http = createHttpClient({ baseUrl: '/api', fetch: fakeFetch(new Response('<html>')) });

    await expect(http.request({ method: 'GET', path: '/n' }, numberParser)).rejects.toBeInstanceOf(ApiError);
  });

  it('accepts an empty answer where none is expected', async () => {
    const http = createHttpClient({ baseUrl: '/api', fetch: fakeFetch(emptyResponse()) });

    await expect(http.send({ method: 'DELETE', path: '/expenses/1' })).resolves.toBeUndefined();
  });

  it('turns a problem into an ApiError', async () => {
    const http = createHttpClient({
      baseUrl: '/api',
      fetch: fakeFetch(problemResponse(409, 'VERSION_CONFLICT', { details: { current: { version: 3 } } })),
    });

    await expect(http.send({ method: 'PATCH', path: '/expenses/1', body: {} })).rejects.toMatchObject({
      status: 409,
      code: 'VERSION_CONFLICT',
      details: { current: { version: 3 } },
    });
  });

  it('turns a failed connection into a network error', async () => {
    const http = createHttpClient({ baseUrl: '/api', fetch: fakeFetch(new TypeError('Failed to fetch')) });

    await expect(http.send({ method: 'GET', path: '/me' })).rejects.toMatchObject({
      status: 0,
      code: 'SERVICE_UNAVAILABLE',
    });
  });

  it('lets a cancelled request through as it is', async () => {
    const controller = new AbortController();
    controller.abort();
    const abort = new DOMException('aborted', 'AbortError');
    const http = createHttpClient({ baseUrl: '/api', fetch: fakeFetch(abort) });

    await expect(http.send({ method: 'GET', path: '/me', signal: controller.signal })).rejects.toBe(abort);
  });
});

describe('an expired session', () => {
  it('sends the request again once when the handler says it renewed the session', async () => {
    const fetch = fakeFetch(problemResponse(401, 'TOKEN_EXPIRED'), jsonResponse(1));
    const onUnauthorized = vi.fn(() => true);
    const http = createHttpClient({ baseUrl: '/api', fetch, onUnauthorized });

    await expect(http.request({ method: 'GET', path: '/n' }, numberParser)).resolves.toBe(1);

    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('gives up when the second attempt fails too', async () => {
    const fetch = fakeFetch(problemResponse(401, 'UNAUTHENTICATED'), problemResponse(401, 'UNAUTHENTICATED'));
    const onUnauthorized = vi.fn(() => true);
    const http = createHttpClient({ baseUrl: '/api', fetch, onUnauthorized });

    await expect(http.send({ method: 'GET', path: '/me' })).rejects.toMatchObject({
      code: 'UNAUTHENTICATED',
    });

    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('throws without a retry when the handler does not renew the session', async () => {
    const fetch = fakeFetch(problemResponse(401, 'UNAUTHENTICATED'));
    const onUnauthorized = vi.fn(() => false);
    const http = createHttpClient({ baseUrl: '/api', fetch, onUnauthorized });

    await expect(http.send({ method: 'GET', path: '/me' })).rejects.toMatchObject({
      code: 'UNAUTHENTICATED',
    });

    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it.each([
    [401, 'INVALID_CREDENTIALS'],
    [403, 'FORBIDDEN'],
    [404, 'NOT_FOUND'],
  ])('does not call the handler for %i %s', async (status, code) => {
    const onUnauthorized = vi.fn(() => false);
    const http = createHttpClient({
      baseUrl: '/api',
      fetch: fakeFetch(problemResponse(status, code)),
      onUnauthorized,
    });

    await expect(http.send({ method: 'POST', path: '/auth/login', body: {} })).rejects.toBeInstanceOf(
      ApiError,
    );

    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('picks up the renewed token on the retry', async () => {
    const fetch = fakeFetch(problemResponse(401, 'TOKEN_EXPIRED'), emptyResponse());
    let token = tokens.accessToken;
    const http = createHttpClient({
      baseUrl: '/api',
      fetch,
      getHeaders: () => ({ authorization: `Bearer ${token}` }),
      onUnauthorized: () => {
        token = 'renewed';
        return true;
      },
    });

    await http.send({ method: 'GET', path: '/me' });

    expect(callOf(fetch, 0).headers.get('authorization')).toBe('Bearer access');
    expect(callOf(fetch, 1).headers.get('authorization')).toBe('Bearer renewed');
  });
});

describe('arrayOf', () => {
  it('parses every element', () => {
    expect(arrayOf(numberParser).parse([1, 2])).toEqual([1, 2]);
  });

  it('rejects a value that is not an array, or a bad element', () => {
    expect(() => arrayOf(numberParser).parse({})).toThrow(TypeError);
    expect(() => arrayOf(numberParser).parse([1, 'x'])).toThrow(TypeError);
  });
});
