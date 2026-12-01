import { type NextRequest, NextResponse } from 'next/server';

import { contentSecurityPolicy } from '@/lib/csp';
import { DEFAULT_APP_PATH, isAppPath, isGuestOnlyPath, loginPathFor } from '@/lib/routes';
import { hasSession } from '@/server/session';

/**
 * Runs before every page: sends people to where they can go, and gives each page its Content-Security-Policy
 * with a nonce of its own. Whether a session is still valid is the API's to say, so this looks only at
 * whether there are cookies. A session that has ended is cleared by the first call that finds out.
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const signedIn = hasSession(request);

  if (isAppPath(pathname) && !signedIn) {
    return NextResponse.redirect(new URL(loginPathFor(`${pathname}${search}`), request.url));
  }
  if (isGuestOnlyPath(pathname) && signedIn) {
    return NextResponse.redirect(new URL(DEFAULT_APP_PATH, request.url));
  }

  const nonce = btoa(crypto.randomUUID());
  const policy = contentSecurityPolicy(nonce, { development: process.env.NODE_ENV === 'development' });
  const headers = new Headers(request.headers);
  headers.set('x-nonce', nonce);
  headers.set('content-security-policy', policy);

  const response = NextResponse.next({ request: { headers } });
  response.headers.set('content-security-policy', policy);
  return response;
}

export const config = {
  matcher: [
    {
      // Pages only: not the BFF's routes, Next.js's own files or the prefetches of links.
      source: '/((?!api|_next/static|_next/image|favicon.ico).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
};
