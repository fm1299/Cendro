import { describe, expect, it } from 'vitest';

import { passesCsrfCheck } from './csrf';

const APP = 'https://app.example.com';

const request = (method: string, headers: Record<string, string> = {}) => ({
  method,
  headers: new Headers(headers),
});

describe('passesCsrfCheck', () => {
  it.each(['GET', 'HEAD', 'OPTIONS', 'get'])('lets %s through without any proof', (method) => {
    expect(passesCsrfCheck(request(method), APP)).toBe(true);
  });

  it.each(['POST', 'PATCH', 'PUT', 'DELETE'])('lets %s through with the origin and the header', (method) => {
    const headers = { origin: APP, 'x-requested-with': 'fetch' };

    expect(passesCsrfCheck(request(method, headers), APP)).toBe(true);
  });

  it.each([
    ['no origin', { 'x-requested-with': 'fetch' }],
    ['another origin', { origin: 'https://evil.example.com', 'x-requested-with': 'fetch' }],
    ['an origin that only starts like ours', { origin: `${APP}.evil.com`, 'x-requested-with': 'fetch' }],
    ['a different scheme', { origin: 'http://app.example.com', 'x-requested-with': 'fetch' }],
    ['the opaque origin of a sandboxed page', { origin: 'null', 'x-requested-with': 'fetch' }],
    ['no X-Requested-With', { origin: APP }],
    ['another X-Requested-With', { origin: APP, 'x-requested-with': 'XMLHttpRequest' }],
    ['neither', {}],
  ])('stops a POST with %s', (_name, headers) => {
    expect(passesCsrfCheck(request('POST', headers), APP)).toBe(false);
  });
});
