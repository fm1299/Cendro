import { createHmac } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { browserAddress, clientAddressHeaders } from './client-address';

describe('browserAddress', () => {
  it.each([
    ['203.0.113.7', 1, '203.0.113.7'],
    ['203.0.113.7, 10.0.0.2', 2, '203.0.113.7'],
    ['2001:db8::1', 1, '2001:db8::1'],
    // What a client put before the trusted proxies' entries is not believed.
    ['6.6.6.6, 203.0.113.7', 1, '203.0.113.7'],
    ['6.6.6.6, 203.0.113.7, 10.0.0.2', 2, '203.0.113.7'],
  ])('reads %s with %i trusted proxies as %s', (header, proxies, expected) => {
    expect(browserAddress(header, proxies)).toBe(expected);
  });

  it.each([
    ['no trusted proxy', '203.0.113.7', 0],
    ['no header', null, 1],
    ['an empty header', '', 1],
    ['more proxies than entries', '203.0.113.7', 3],
    ['something that is not an address', 'unknown', 1],
    ['an address with a port', '203.0.113.7:4000', 1],
  ])('gives nothing for %s', (_name, header, proxies) => {
    expect(browserAddress(header, proxies)).toBeNull();
  });
});

describe('clientAddressHeaders', () => {
  const secret = 's'.repeat(32);

  it('signs the address the way the API checks it', () => {
    const expected = createHmac('sha256', secret).update('client-ip:203.0.113.7').digest('hex');

    expect(clientAddressHeaders('203.0.113.7', secret)).toEqual({
      'x-client-ip': '203.0.113.7',
      'x-client-ip-signature': expected,
    });
  });

  it('sends nothing without an address or a secret', () => {
    expect(clientAddressHeaders(null, secret)).toEqual({});
    expect(clientAddressHeaders('203.0.113.7', undefined)).toEqual({});
  });
});
