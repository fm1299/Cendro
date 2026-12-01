import 'server-only';

import { refreshResponseSchema, type Tokens } from '@expenses/shared';
import { type NextRequest, NextResponse } from 'next/server';

import { browserAddress } from './client-address';
import { passesCsrfCheck } from './csrf';
import { readServerEnv, type ServerEnv } from './env';
import { problemResponse, requestIdOf } from './problem';
import { clearSession, readSession, writeSession } from './session';
import { callApi, problemCodeOf, type UpstreamCall } from './upstream';

/** The only headers of the API's answer that reach the browser. Cookies and tokens never do. */
const RELAYED_HEADERS = [
  'content-type',
  'content-disposition',
  'retry-after',
  'cache-control',
  'x-request-id',
];

/** Answers that mean the session is over, whichever token was behind it. */
const SESSION_OVER = new Set(['UNAUTHENTICATED', 'TOKEN_EXPIRED']);

/**
 * `/auth/*` is handled by the sign-in routes, which turn tokens into cookies. These are the only auth routes
 * that carry no tokens, so they may be forwarded as they are.
 */
const FORWARDED_AUTH_PATHS = new Set(['auth/password/forgot', 'auth/password/reset']);

/** One path segment: letters, digits and a few separators, never `.` or `..` alone. */
const SEGMENT = /^[A-Za-z0-9_~-][A-Za-z0-9._~-]*$/;

export type Refreshed = { tokens: Tokens } | { ended: true } | { unavailable: true };

export function appOriginOf(request: NextRequest, env: ServerEnv): string {
  return env.appOrigin ?? request.nextUrl.origin;
}

export function relay(upstream: Response, requestId: string): NextResponse {
  const headers = new Headers({ 'x-request-id': requestId });
  for (const name of RELAYED_HEADERS) {
    const value = upstream.headers.get(name);
    if (value) {
      headers.set(name, value);
    }
  }
  // A status that has no body can't be given one.
  return new NextResponse(upstream.status === 204 ? null : upstream.body, {
    status: upstream.status,
    headers,
  });
}

/** Trades the refresh token for new tokens. */
export async function refreshTokens(
  env: ServerEnv,
  refreshToken: string,
  context: Pick<UpstreamCall, 'requestId' | 'address'>,
): Promise<Refreshed> {
  const response = await callApi(env, {
    ...context,
    method: 'POST',
    path: '/auth/refresh',
    body: JSON.stringify({ refreshToken }),
    contentType: 'application/json',
  });
  if (!response) {
    return { unavailable: true };
  }
  if (response.status === 401) {
    return { ended: true };
  }
  const parsed = response.ok
    ? refreshResponseSchema.safeParse(await response.json().catch(() => null))
    : null;
  return parsed?.success ? { tokens: parsed.data.tokens } : { unavailable: true };
}

/**
 * Forwards a browser's call to the API with the session's access token, which the browser never sees
 * (ARCHITECTURE §6). When the access token is gone or has expired, it is renewed once and the call is made
 * again, and the renewed tokens go back to the browser as cookies.
 */
export async function proxyToApi(
  request: NextRequest,
  segments: string[],
  env: ServerEnv = readServerEnv(),
): Promise<NextResponse> {
  const requestId = requestIdOf(request);

  if (!passesCsrfCheck(request, appOriginOf(request, env))) {
    return problemResponse('FORBIDDEN', requestId);
  }
  const path = segments.join('/');
  if (
    !segments.every((segment) => SEGMENT.test(segment)) ||
    (segments[0] === 'auth' && !FORWARDED_AUTH_PATHS.has(path))
  ) {
    return problemResponse('NOT_FOUND', requestId);
  }

  const address = browserAddress(request.headers.get('x-forwarded-for'), env.trustedProxies);
  const call: UpstreamCall = {
    method: request.method,
    path: `/${path}`,
    search: request.nextUrl.search,
    // Read once, so that it can be sent again.
    body: ['GET', 'HEAD'].includes(request.method) ? undefined : await request.arrayBuffer(),
    contentType: request.headers.get('content-type'),
    accept: request.headers.get('accept'),
    requestId,
    address,
  };

  const session = readSession(request);
  const state: { accessToken: string | null; renewed: Tokens | null } = {
    accessToken: session.accessToken,
    renewed: null,
  };

  /** Renews the session. Gives the answer to send instead when that isn't possible. */
  const renew = async (): Promise<NextResponse | null> => {
    if (!session.refreshToken) {
      return null;
    }
    const result = await refreshTokens(env, session.refreshToken, { requestId, address });
    if ('tokens' in result) {
      state.renewed = result.tokens;
      state.accessToken = result.tokens.accessToken;
      return null;
    }
    if ('unavailable' in result) {
      return problemResponse('SERVICE_UNAVAILABLE', requestId);
    }
    const ended = problemResponse('UNAUTHENTICATED', requestId);
    clearSession(ended);
    return ended;
  };

  if (!state.accessToken) {
    const failed = await renew();
    if (failed) {
      return failed;
    }
  }

  let upstream = await callApi(env, { ...call, accessToken: state.accessToken });
  let code = upstream?.status === 401 ? await problemCodeOf(upstream) : null;
  if (upstream && code === 'TOKEN_EXPIRED' && !state.renewed && session.refreshToken) {
    const failed = await renew();
    if (failed) {
      return failed;
    }
    upstream = await callApi(env, { ...call, accessToken: state.accessToken });
    code = upstream?.status === 401 ? await problemCodeOf(upstream) : null;
  }
  if (!upstream) {
    return problemResponse('SERVICE_UNAVAILABLE', requestId);
  }

  const response = relay(upstream, requestId);
  if (state.renewed) {
    writeSession(response, state.renewed);
  }
  // A session the API no longer accepts must not leave its cookies behind, or the browser would keep
  // being sent to pages it can't use.
  if (state.accessToken && code !== null && SESSION_OVER.has(code)) {
    clearSession(response);
  }
  return response;
}
