import { type ExecutionContext, Injectable } from '@nestjs/common';
import { ThrottlerGuard, type ThrottlerLimitDetail } from '@nestjs/throttler';
import type { Request } from 'express';

import { AppError } from '../errors/app-error';

/** Runs after authentication, so that signed-in requests are counted per user. */
@Injectable()
export class RateLimitGuard extends ThrottlerGuard {
  protected override async getTracker(req: Record<string, unknown>): Promise<string> {
    const { user } = req as unknown as Request;
    // The base class groups IPv6 addresses by subnet, since one client holds many of them.
    return user ? `user:${user.id}` : `ip:${await super.getTracker(req)}`;
  }

  protected override throwThrottlingException(
    _context: ExecutionContext,
    { timeToBlockExpire }: ThrottlerLimitDetail,
  ): Promise<void> {
    const retryAfterSeconds = Math.max(1, timeToBlockExpire);
    return Promise.reject(new AppError('RATE_LIMITED', { details: { retryAfterSeconds } }));
  }
}
