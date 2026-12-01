import 'server-only';

import { authResponseSchema } from '@expenses/shared';
import { type NextRequest, NextResponse } from 'next/server';

import { appOriginOf, refreshTokens, relay } from './api-proxy';
import { browserAddress } from './client-address';
import { passesCsrfCheck } from './csrf';
import { readServerEnv, type ServerEnv } from './env';
import { problemResponse, requestIdOf } from './problem';
import { clearSession, readSession, writeSession } from './session';
import { callApi } from './upstream';

export type SignInPath = '/auth/login' | '/auth/register' | '/auth/demo';

const MAX_DEVICE_INFO = 200;

/** Names the browser in the user's list of sessions, unless the request says something better. */
async function withDeviceInfo(request: NextRequest): Promise<string | undefined> {
  const text = await request.text();
  if (text === '') {
    return undefined;
  }
  try {
    const body: unknown = JSON.parse(text);
    if (typeof body === 'object' && body !== null && !Array.isArray(body) && !('deviceInfo' in body)) {
      const agent = request.headers.get('user-agent');
      return JSON.stringify(
        agent ? { ...body, deviceInfo: `web: ${agent}`.slice(0, MAX_DEVICE_INFO) } : body,
      );
    }
  } catch {
    // Malformed JSON is the API's to reject, with its own error.
  }
  return text;
}

/**
 * Signs in, registers or starts a demo. The API answers with the user and the tokens. The tokens go into
 * cookies, and the browser is told only about the user.
 */
export async function handleSignIn(
  request: NextRequest,
  path: SignInPath,
  env: ServerEnv = readServerEnv(),
): Promise<NextResponse> {
  const requestId = requestIdOf(request);
  if (!passesCsrfCheck(request, appOriginOf(request, env))) {
    return problemResponse('FORBIDDEN', requestId);
  }

  const upstream = await callApi(env, {
    method: 'POST',
    path,
    body: path === '/auth/demo' ? undefined : await withDeviceInfo(request),
    contentType: request.headers.get('content-type'),
    requestId,
    address: browserAddress(request.headers.get('x-forwarded-for'), env.trustedProxies),
  });
  if (!upstream) {
    return problemResponse('SERVICE_UNAVAILABLE', requestId);
  }
  if (!upstream.ok) {
    return relay(upstream, requestId);
  }

  const session = authResponseSchema.safeParse(await upstream.json().catch(() => null));
  if (!session.success) {
    return problemResponse('INTERNAL', requestId);
  }
  const response = NextResponse.json(
    { user: session.data.user },
    { status: upstream.status, headers: { 'x-request-id': requestId } },
  );
  writeSession(response, session.data.tokens);
  return response;
}

/** Ends the session at the API, and in the browser whether or not that worked. */
export async function handleSignOut(
  request: NextRequest,
  env: ServerEnv = readServerEnv(),
): Promise<NextResponse> {
  const requestId = requestIdOf(request);
  if (!passesCsrfCheck(request, appOriginOf(request, env))) {
    return problemResponse('FORBIDDEN', requestId);
  }

  const address = browserAddress(request.headers.get('x-forwarded-for'), env.trustedProxies);
  const { accessToken, refreshToken } = readSession(request);
  if (refreshToken) {
    const logOut = (token: string, refresh: string) =>
      callApi(env, {
        method: 'POST',
        path: '/auth/logout',
        body: JSON.stringify({ refreshToken: refresh }),
        contentType: 'application/json',
        accessToken: token,
        requestId,
        address,
      });

    const first = accessToken ? await logOut(accessToken, refreshToken) : null;
    if (!first?.ok) {
      // Signing out needs a valid access token, which expires sooner than the session does.
      const renewed = await refreshTokens(env, refreshToken, { requestId, address });
      if ('tokens' in renewed) {
        await logOut(renewed.tokens.accessToken, renewed.tokens.refreshToken);
      }
    }
  }

  const response = new NextResponse(null, { status: 204, headers: { 'x-request-id': requestId } });
  clearSession(response);
  return response;
}
