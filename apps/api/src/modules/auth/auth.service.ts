import type { AuthResponse, LoginRequest, RegisterRequest, Tokens } from '@expenses/shared';
import { Injectable, Logger } from '@nestjs/common';
import { v7 as uuidv7 } from 'uuid';

import { AppError } from '../../common/errors/app-error';
import { toMe, type UserAccount, UsersService } from '../users';
import { isCommonPassword } from './domain/common-passwords';
import { decideRefresh } from './domain/refresh-decision';
import { PasswordService } from './password.service';
import { RefreshTokenRepository } from './refresh-token.repository';
import { REFRESH_TOKEN_TTL_MS, TokenService } from './token.service';

type RefreshToken = { userId: string; familyId: string; token: string; expiresAt: Date };

const refreshExpiry = (now: Date) => new Date(now.getTime() + REFRESH_TOKEN_TTL_MS);

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly users: UsersService,
    private readonly passwords: PasswordService,
    private readonly tokens: TokenService,
    private readonly refreshTokens: RefreshTokenRepository,
  ) {}

  async register({ password, ...profile }: RegisterRequest): Promise<AuthResponse> {
    if (isCommonPassword(password)) {
      throw new AppError('VALIDATION_FAILED', {
        detail: 'One or more fields are invalid.',
        errors: [{ path: 'password', code: 'common_password', message: 'This password is too common' }],
      });
    }
    const user = await this.users.create({ ...profile, passwordHash: await this.passwords.hash(password) });
    return this.startSession(user);
  }

  async login({ email, password, deviceInfo }: LoginRequest): Promise<AuthResponse> {
    const user = await this.users.findByEmail(email);
    const matches = await this.passwords.verify(user?.passwordHash ?? null, password);
    if (!user || !matches) {
      throw new AppError('INVALID_CREDENTIALS');
    }
    // Said only to someone who knows the password.
    if (user.status !== 'active') {
      throw new AppError('ACCOUNT_DISABLED');
    }
    return this.startSession(user, deviceInfo);
  }

  /** Every way of failing gives the same UNAUTHENTICATED. */
  async refresh(presented: string): Promise<Tokens> {
    const now = new Date();
    const refreshed = await this.rotate(presented, now);
    if (!refreshed) {
      throw new AppError('UNAUTHENTICATED');
    }

    const user = await this.users.findById(refreshed.userId);
    if (user?.status !== 'active') {
      await this.endSession(refreshed.userId, refreshed.token);
      throw new AppError('UNAUTHENTICATED');
    }
    return this.issueTokens(user, refreshed);
  }

  /**
   * Deletes the account of the signed-in user, who has to give the password again, since a stolen access token
   * must not be enough to destroy it. The sessions go with the account. A demo account has nothing to keep.
   */
  async deleteAccount(userId: string, password: string): Promise<void> {
    const user = await this.users.getSignedIn(userId);
    if (user.isDemo) {
      throw new AppError('DEMO_RESTRICTED');
    }
    if (!(await this.passwords.verify(user.passwordHash, password))) {
      throw new AppError('INVALID_CREDENTIALS');
    }
    await this.users.delete(userId);
  }

  /** Signs out of the session the token belongs to, if it is one of the user's. */
  async logout(userId: string, presented: string): Promise<void> {
    await this.endSession(userId, presented);
  }

  /** Returns null for a token that can't be used. The revocation it may cause is committed either way. */
  private rotate(presented: string, now: Date): Promise<RefreshToken | null> {
    const next = this.tokens.nextRefreshToken(presented);
    const nextHash = this.tokens.hashRefreshToken(next);

    return this.refreshTokens.withLock(this.tokens.hashRefreshToken(presented), async (current, sessions) => {
      if (!current) {
        return null;
      }
      const { userId, familyId } = current;

      switch (decideRefresh(current, now)) {
        case 'rotate': {
          const expiresAt = refreshExpiry(now);
          await sessions.rotate(userId, current, { tokenHash: nextHash, expiresAt }, now);
          return { userId, familyId, token: next, expiresAt };
        }
        case 'replay': {
          const successor = await sessions.findById(userId, current.replacedById ?? '');
          // Gone if the session moved on or ended in the meantime, or the secret changed.
          if (successor?.tokenHash !== nextHash || successor.revokedAt !== null) {
            return null;
          }
          return { userId, familyId, token: next, expiresAt: successor.expiresAt };
        }
        case 'revoke-family': {
          await sessions.revokeFamily(userId, familyId, now);
          this.logger.warn({ userId, familyId }, 'A used refresh token was presented again');
          return null;
        }
        case 'reject': {
          return null;
        }
      }
    });
  }

  private async endSession(userId: string, presented: string): Promise<void> {
    await this.refreshTokens.withLock(this.tokens.hashRefreshToken(presented), async (token, sessions) => {
      if (token?.userId === userId) {
        await sessions.revokeFamily(userId, token.familyId, new Date());
      }
    });
  }

  private async startSession(user: UserAccount, deviceInfo?: string): Promise<AuthResponse> {
    const refresh = {
      userId: user.id,
      familyId: uuidv7(),
      token: this.tokens.newRefreshToken(),
      expiresAt: refreshExpiry(new Date()),
    };
    await this.refreshTokens.create(user.id, {
      familyId: refresh.familyId,
      tokenHash: this.tokens.hashRefreshToken(refresh.token),
      deviceInfo: deviceInfo ?? null,
      expiresAt: refresh.expiresAt,
    });
    return { user: toMe(user), tokens: await this.issueTokens(user, refresh) };
  }

  private async issueTokens(user: UserAccount, refresh: RefreshToken): Promise<Tokens> {
    const access = await this.tokens.issueAccessToken(user);
    return {
      accessToken: access.token,
      accessTokenExpiresAt: access.expiresAt.toISOString(),
      refreshToken: refresh.token,
      refreshTokenExpiresAt: refresh.expiresAt.toISOString(),
    };
  }
}
