/**
 * The Content-Security-Policy for a page (ARCHITECTURE §6). Scripts need this request's nonce, so injected
 * markup can't run, and `strict-dynamic` lets the scripts Next.js loads load their own chunks.
 *
 * Styles are allowed inline because the components we use write their own `<style>` elements and `style`
 * attributes while they run, and a stylesheet can't run code. `unsafe-eval` is for development, where React
 * rebuilds server errors in the browser.
 */
export function contentSecurityPolicy(nonce: string, { development }: { development: boolean }): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${development ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}
