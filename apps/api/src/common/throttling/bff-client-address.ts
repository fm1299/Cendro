import { createHmac, timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';

import type { NextFunction, Request, RequestHandler, Response } from 'express';

/** The browser's address, as the web app's server saw it. */
export const CLIENT_IP_HEADER = 'x-client-ip';
/** Proves the address came from the web app's server, which shares the secret. */
export const CLIENT_IP_SIGNATURE_HEADER = 'x-client-ip-signature';

export function signClientAddress(secret: string, address: string): string {
  return createHmac('sha256', secret).update(`client-ip:${address}`).digest('hex');
}

function header(request: Request, name: string): string | null {
  const value = request.headers[name];
  return typeof value === 'string' ? value : null;
}

function signatureMatches(secret: string, address: string, presented: string): boolean {
  const expected = Buffer.from(signClientAddress(secret, address), 'hex');
  const actual = Buffer.from(presented, 'hex');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/**
 * Every web user reaches the API through the web app's server, so counting by the connection's address would
 * make them share one set of rate limits (ARCHITECTURE §6). The server passes on the browser's address, signed
 * with a secret only it and the API know. A client that talks to the API directly can't sign one, so its own
 * address is counted. A bad or missing signature is ignored rather than refused.
 */
export function bffClientAddress(secret: string): RequestHandler {
  return (request: Request, _response: Response, next: NextFunction) => {
    const address = header(request, CLIENT_IP_HEADER);
    const signature = header(request, CLIENT_IP_SIGNATURE_HEADER);
    if (address && signature && isIP(address) !== 0 && signatureMatches(secret, address, signature)) {
      // Shadows the getter, so that rate limits and logs both see the browser.
      Object.defineProperty(request, 'ip', { value: address, configurable: true });
    }
    next();
  };
}
