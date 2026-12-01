/** The pages that need a signed-in user: everything in the `(app)` route group. */
export const APP_PATHS = ['/dashboard', '/expenses', '/categories', '/settings'] as const;

/** The pages for someone who is not signed in. A signed-in user has no use for them. */
const GUEST_ONLY_PATHS = ['/', '/login', '/register'] as const;

export const DEFAULT_APP_PATH = '/dashboard';

const isUnder = (pathname: string, base: string) => pathname === base || pathname.startsWith(`${base}/`);

export function isAppPath(pathname: string): boolean {
  return APP_PATHS.some((base) => isUnder(pathname, base));
}

export function isGuestOnlyPath(pathname: string): boolean {
  return GUEST_ONLY_PATHS.some((path) => pathname === path);
}

/**
 * Where to go after signing in. It comes from the address bar, so it is used only when it is a page of this
 * app: anything else, such as another site or a protocol-relative address, falls back to the dashboard.
 */
export function safeRedirectPath(
  next: string | null | undefined,
  fallback: string = DEFAULT_APP_PATH,
): string {
  if (!next?.startsWith('/') || next.startsWith('//') || next.includes('\\')) {
    return fallback;
  }
  try {
    const url = new URL(next, 'https://app.invalid');
    return url.origin === 'https://app.invalid' && isAppPath(url.pathname)
      ? `${url.pathname}${url.search}`
      : fallback;
  } catch {
    return fallback;
  }
}

/** The sign-in page, remembering where the user was headed. */
export function loginPathFor(destination: string): string {
  return `/login?next=${encodeURIComponent(destination)}`;
}
