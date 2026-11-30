import { createHash, createHmac, hkdfSync, randomBytes } from 'node:crypto';

import { userRoleSchema, uuidSchema } from '@expenses/shared';
import { Inject, Injectable } from '@nestjs/common';
import { errors, jwtVerify, SignJWT } from 'jose';
import { z } from 'zod';

import type { AuthenticatedUser } from '../../common/context/current-user.decorator';
import { AppError } from '../../common/errors/app-error';
import { ENV } from '../../config/config.module';
import type { Env } from '../../config/env.schema';

export const ACCESS_TOKEN_TTL_MS = 15 * 60 * 1000;
export const REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;

const ALGORITHM = 'HS256';

const claimsSchema = z.object({ sub: uuidSchema, role: userRoleSchema, demo: z.boolean() });

type SigningKey = { id: string; key: Uint8Array };

/** The id names a secret in a token's header without revealing anything about it. */
function signingKey(secret: string): SigningKey {
  const id = createHash('sha256').update(`kid:${secret}`).digest('hex').slice(0, 16);
  return { id, key: new TextEncoder().encode(secret) };
}

@Injectable()
export class TokenService {
  private readonly current: SigningKey;
  private readonly keys: Map<string, Uint8Array>;
  private readonly rotationKey: Buffer;

  constructor(@Inject(ENV) env: Env) {
    this.current = signingKey(env.JWT_SECRET);
    const previous = env.JWT_SECRET_PREVIOUS ? [signingKey(env.JWT_SECRET_PREVIOUS)] : [];
    this.keys = new Map([...previous, this.current].map(({ id, key }) => [id, key]));
    // A key of its own, so that nothing signed for one purpose is valid for the other.
    this.rotationKey = Buffer.from(hkdfSync('sha256', env.JWT_SECRET, '', 'refresh-token-rotation', 32));
  }

  async issueAccessToken(user: AuthenticatedUser): Promise<{ token: string; expiresAt: Date }> {
    // `exp` has whole seconds, so the reported expiry is rounded the same way.
    const issuedAt = Math.floor(Date.now() / 1000);
    const expiresAt = issuedAt + ACCESS_TOKEN_TTL_MS / 1000;
    const token = await new SignJWT({ role: user.role, demo: user.isDemo })
      .setProtectedHeader({ alg: ALGORITHM, typ: 'JWT', kid: this.current.id })
      .setSubject(user.id)
      .setIssuedAt(issuedAt)
      .setExpirationTime(expiresAt)
      .sign(this.current.key);
    return { token, expiresAt: new Date(expiresAt * 1000) };
  }

  /** Throws TOKEN_EXPIRED for a token that only needs refreshing, and UNAUTHENTICATED for anything else. */
  async verifyAccessToken(token: string): Promise<AuthenticatedUser> {
    try {
      const { payload } = await jwtVerify(
        token,
        ({ kid }) => {
          const key = this.keys.get(kid ?? '');
          if (!key) {
            throw new errors.JWSSignatureVerificationFailed();
          }
          return key;
        },
        { algorithms: [ALGORITHM], requiredClaims: ['sub', 'exp'] },
      );
      const { sub, role, demo } = claimsSchema.parse(payload);
      return { id: sub, role, isDemo: demo };
    } catch (error) {
      // The signature is checked before the expiry, so a forged token never reaches this.
      throw new AppError(error instanceof errors.JWTExpired ? 'TOKEN_EXPIRED' : 'UNAUTHENTICATED');
    }
  }

  /** The first refresh token of a session: 256 random bits. */
  newRefreshToken(): string {
    return randomBytes(32).toString('base64url');
  }

  /**
   * The token that replaces this one. It is derived rather than random, so that a request that raced with the
   * rotation can be given the same token again without the server ever storing it.
   */
  nextRefreshToken(token: string): string {
    return createHmac('sha256', this.rotationKey).update(token).digest('base64url');
  }

  /** Only this is stored. The tokens are random enough to need no salt or slow hash. */
  hashRefreshToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }
}
