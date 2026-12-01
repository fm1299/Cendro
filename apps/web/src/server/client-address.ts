import 'server-only';

import { createHmac } from 'node:crypto';
import { isIP } from 'node:net';

/** Mirrors `apps/api/src/common/throttling/bff-client-address.ts`, which checks what this produces. */
export const CLIENT_IP_HEADER = 'x-client-ip';
export const CLIENT_IP_SIGNATURE_HEADER = 'x-client-ip-signature';

/**
 * The browser's address, from the `X-Forwarded-For` that `trustedProxies` reverse proxies in front of this
 * server added to. The last entry came from the nearest proxy, so the list is read from the right, and
 * anything a client put before it is ignored. With no trusted proxy there is nothing to read it from.
 */
export function browserAddress(forwardedFor: string | null, trustedProxies: number): string | null {
  if (trustedProxies < 1 || !forwardedFor) {
    return null;
  }
  const entries = forwardedFor.split(',').map((entry) => entry.trim());
  const address = entries[entries.length - trustedProxies];
  return address && isIP(address) !== 0 ? address : null;
}

/** The headers that tell the API which browser a request is for, or none when that isn't known. */
export function clientAddressHeaders(
  address: string | null,
  secret: string | undefined,
): Record<string, string> {
  if (!address || !secret) {
    return {};
  }
  return {
    [CLIENT_IP_HEADER]: address,
    [CLIENT_IP_SIGNATURE_HEADER]: createHmac('sha256', secret).update(`client-ip:${address}`).digest('hex'),
  };
}
