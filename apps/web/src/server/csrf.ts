import 'server-only';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** What a script on this site adds to its requests, and a form on another site can't. */
export const REQUESTED_WITH_HEADER = 'x-requested-with';
export const REQUESTED_WITH_VALUE = 'fetch';

type Requested = { method: string; headers: { get: (name: string) => string | null } };

/**
 * Whether a request may act on the signed-in user's behalf (ARCHITECTURE §6). The cookies go along with
 * requests from other sites too, so a request that changes anything must come from this site's own origin
 * and carry the header that only its own scripts set. Reading is always allowed.
 */
export function passesCsrfCheck(request: Requested, appOrigin: string): boolean {
  if (SAFE_METHODS.has(request.method.toUpperCase())) {
    return true;
  }
  return (
    request.headers.get('origin') === appOrigin &&
    request.headers.get(REQUESTED_WITH_HEADER) === REQUESTED_WITH_VALUE
  );
}
