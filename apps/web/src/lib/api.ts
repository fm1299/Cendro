import { createApiClient } from '@expenses/api-client';

import { isAppPath, loginPathFor } from './routes';

/** Sends the browser to the sign-in page, which brings it back here afterwards. */
function leaveForSignIn(): void {
  const { pathname, search } = window.location;
  // Pages for visitors have nothing to lose, and sending them to themselves would loop.
  if (isAppPath(pathname)) {
    window.location.assign(loginPathFor(`${pathname}${search}`));
  }
}

/**
 * The API as the browser reaches it: through this app's own server, which keeps the tokens in cookies
 * (ARCHITECTURE §6). The header is what the server asks of every request that changes something.
 */
export const api = createApiClient({
  baseUrl: '/api',
  getHeaders: () => ({ 'x-requested-with': 'fetch' }),
  onUnauthorized: () => {
    // The server has already tried to renew the session, so there is nothing left to retry.
    leaveForSignIn();
    return false;
  },
});
