/** What to do with a presented refresh token (ARCHITECTURE §3.3). */

/** How long after a rotation the old token still gets its replacement, for requests that raced. */
export const REUSE_GRACE_MS = 30_000;

export type RefreshTokenState = {
  expiresAt: Date;
  revokedAt: Date | null;
  /** Set when the token was revoked by rotating it, as opposed to signing out. */
  replacedById: string | null;
};

export type RefreshDecision = 'rotate' | 'replay' | 'revoke-family' | 'reject';

export function decideRefresh(token: RefreshTokenState, now: Date): RefreshDecision {
  const expired = token.expiresAt.getTime() <= now.getTime();
  if (token.revokedAt === null) {
    return expired ? 'reject' : 'rotate';
  }
  // Signing out already ended the session.
  if (token.replacedById === null) {
    return 'reject';
  }
  // A token used again this late has been copied, and there is no telling which holder is the thief.
  if (now.getTime() - token.revokedAt.getTime() > REUSE_GRACE_MS) {
    return 'revoke-family';
  }
  return expired ? 'reject' : 'replay';
}
