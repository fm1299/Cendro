import type { Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';

import {
  bffClientAddress,
  CLIENT_IP_HEADER,
  CLIENT_IP_SIGNATURE_HEADER,
  signClientAddress,
} from './bff-client-address';

const SECRET = 'a-shared-secret-of-at-least-32-characters';

/** What the middleware sees of a request: its headers and the address the connection came from. */
function run(headers: Record<string, string | string[]>, secret = SECRET) {
  const request = { headers, ip: '10.0.0.1' } as unknown as Request;
  const next = vi.fn();
  bffClientAddress(secret)(request, {} as Response, next);
  return { ip: request.ip, next };
}

describe('bffClientAddress', () => {
  it('counts the browser address when the web app signed it', () => {
    const headers = {
      [CLIENT_IP_HEADER]: '203.0.113.7',
      [CLIENT_IP_SIGNATURE_HEADER]: signClientAddress(SECRET, '203.0.113.7'),
    };

    const { ip, next } = run(headers);

    expect(ip).toBe('203.0.113.7');
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('accepts an IPv6 address', () => {
    const address = '2001:db8::1';

    const { ip } = run({
      [CLIENT_IP_HEADER]: address,
      [CLIENT_IP_SIGNATURE_HEADER]: signClientAddress(SECRET, address),
    });

    expect(ip).toBe(address);
  });

  it.each([
    [
      'a forged signature',
      {
        [CLIENT_IP_SIGNATURE_HEADER]: signClientAddress('another-secret-another-secret-1234', '203.0.113.7'),
      },
    ],
    [
      'a signature for another address',
      { [CLIENT_IP_SIGNATURE_HEADER]: signClientAddress(SECRET, '203.0.113.8') },
    ],
    ['a signature that is not hex', { [CLIENT_IP_SIGNATURE_HEADER]: 'not-hex' }],
    ['a signature of the wrong length', { [CLIENT_IP_SIGNATURE_HEADER]: 'abcd' }],
    ['no signature', {}],
  ])('keeps the connection address given %s', (_name, signature) => {
    const { ip, next } = run({ [CLIENT_IP_HEADER]: '203.0.113.7', ...signature });

    expect(ip).toBe('10.0.0.1');
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('ignores a signed value that is not an address', () => {
    const { ip } = run({
      [CLIENT_IP_HEADER]: 'not-an-ip',
      [CLIENT_IP_SIGNATURE_HEADER]: signClientAddress(SECRET, 'not-an-ip'),
    });

    expect(ip).toBe('10.0.0.1');
  });

  it('ignores a signature without an address, and repeated headers', () => {
    expect(run({ [CLIENT_IP_SIGNATURE_HEADER]: signClientAddress(SECRET, '203.0.113.7') }).ip).toBe(
      '10.0.0.1',
    );
    expect(
      run({
        [CLIENT_IP_HEADER]: ['203.0.113.7', '203.0.113.8'],
        [CLIENT_IP_SIGNATURE_HEADER]: signClientAddress(SECRET, '203.0.113.7'),
      }).ip,
    ).toBe('10.0.0.1');
  });
});
