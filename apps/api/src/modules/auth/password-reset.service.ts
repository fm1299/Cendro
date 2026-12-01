import { createHash, randomBytes } from 'node:crypto';

import { Inject, Injectable, Logger } from '@nestjs/common';

import { AppError } from '../../common/errors/app-error';
import { ENV } from '../../config/config.module';
import type { Env } from '../../config/env.schema';
import { MAILER, type Mailer } from '../../infra/mail/mailer.port';
import { UsersService } from '../users';
import { isCommonPassword } from './domain/common-passwords';
import { buildResetEmail, resetLink } from './domain/reset-email';
import { PasswordResetRepository } from './password-reset.repository';
import { PasswordService } from './password.service';
import { RefreshTokenRepository } from './refresh-token.repository';

/** How long the link in an email works (ARCHITECTURE §3.3). */
export const RESET_TOKEN_TTL_MINUTES = 60;

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

@Injectable()
export class PasswordResetService {
  private readonly logger = new Logger(PasswordResetService.name);

  constructor(
    private readonly users: UsersService,
    private readonly passwords: PasswordService,
    private readonly resets: PasswordResetRepository,
    private readonly sessions: RefreshTokenRepository,
    @Inject(MAILER) private readonly mailer: Mailer,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /**
   * Emails a link for choosing a new password, if there is an account to send it to. The answer is the same
   * either way, and does not wait for the email, so that it can't tell who has an account.
   */
  async request(email: string): Promise<void> {
    const user = await this.users.findByEmail(email);
    // Made either way, so that the two cases do the same work.
    const token = randomBytes(32).toString('base64url');
    if (user?.status !== 'active') {
      return;
    }
    const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MINUTES * 60_000);
    await this.resets.replaceFor(user.id, { tokenHash: hashToken(token), expiresAt });

    const message = buildResetEmail(resetLink(this.env.APP_ORIGIN, token), RESET_TOKEN_TTL_MINUTES);
    // Not awaited. A failure is for the logs: the user can ask again.
    void this.mailer.send({ to: user.email, ...message }).catch((error: unknown) => {
      this.logger.error({ err: error, userId: user.id }, 'The password reset email was not sent');
    });
  }

  /** Sets the password the token was issued for, and ends every session, since someone else may have had it. */
  async reset(token: string, newPassword: string): Promise<void> {
    // Before the token is used up, so that a password that is refused doesn't cost the user their link.
    if (isCommonPassword(newPassword)) {
      throw new AppError('VALIDATION_FAILED', {
        detail: 'One or more fields are invalid.',
        errors: [{ path: 'newPassword', code: 'common_password', message: 'This password is too common' }],
      });
    }
    const now = new Date();
    const userId = await this.resets.consume(hashToken(token), now);
    if (userId === null) {
      throw new AppError('VALIDATION_FAILED', {
        detail: 'One or more fields are invalid.',
        errors: [{ path: 'token', code: 'invalid_token', message: 'The link is not valid or has expired' }],
      });
    }
    await this.users.setPasswordHash(userId, await this.passwords.hash(newPassword));
    await this.sessions.revokeAll(userId, now);
  }
}
