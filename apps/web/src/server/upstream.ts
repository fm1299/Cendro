import 'server-only';

import { clientAddressHeaders } from './client-address';
import type { ServerEnv } from './env';

const TIMEOUT_MS = 30_000;

export type UpstreamCall = {
  method: string;
  /** The API path without the `/v1`, such as `/expenses/export.csv`. */
  path: string;
  /** With its `?`, or empty. */
  search?: string;
  body?: ArrayBuffer | string | undefined;
  contentType?: string | null | undefined;
  accept?: string | null | undefined;
  accessToken?: string | null | undefined;
  requestId: string;
  /** The browser's address, when it is known. */
  address: string | null;
};

/** Calls the API. Gives null when it can't be reached, so that callers can tell that from an error answer. */
export async function callApi(env: ServerEnv, call: UpstreamCall): Promise<Response | null> {
  const headers = new Headers({
    accept: call.accept ?? 'application/json',
    'x-request-id': call.requestId,
    ...clientAddressHeaders(call.address, env.bffSecret),
  });
  if (call.contentType) {
    headers.set('content-type', call.contentType);
  }
  if (call.accessToken) {
    headers.set('authorization', `Bearer ${call.accessToken}`);
  }

  try {
    return await fetch(`${env.apiUrl}/v1${call.path}${call.search ?? ''}`, {
      method: call.method,
      headers,
      body: call.body ?? null,
      redirect: 'manual',
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    return null;
  }
}

/** The error code of a failed answer, read without using it up. */
export async function problemCodeOf(response: Response): Promise<string | null> {
  try {
    const body: unknown = await response.clone().json();
    if (typeof body === 'object' && body !== null && 'code' in body && typeof body.code === 'string') {
      return body.code;
    }
  } catch {
    // Not JSON: not a problem the API sent.
  }
  return null;
}
