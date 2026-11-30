/** The rate limits of ARCHITECTURE §5.5, counted in Redis so that every instance shares them. */
import { createHash } from 'node:crypto';

import { ThrottlerStorageRedisService } from '@nest-lab/throttler-storage-redis';
import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { ThrottlerModuleOptions, ThrottlerStorage } from '@nestjs/throttler';
import { RATE_LIMITS } from '@expenses/shared';
import type { Request } from 'express';
import type { Redis } from 'ioredis';

import { AppError } from '../errors/app-error';
import { RATE_LIMIT_POLICY, type RateLimitPolicy } from './rate-limit.decorator';

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

const reflector = new Reflector();

function policyOf(context: ExecutionContext): RateLimitPolicy {
  const targets = [context.getHandler(), context.getClass()];
  return reflector.getAllAndOverride<RateLimitPolicy | undefined>(RATE_LIMIT_POLICY, targets) ?? 'general';
}

/** The email in the body, which hasn't been validated yet. */
function emailOf(context: ExecutionContext): string | null {
  const body: unknown = context.switchToHttp().getRequest<Request>().body;
  if (typeof body !== 'object' || body === null || !('email' in body) || typeof body.email !== 'string') {
    return null;
  }
  return body.email.trim().toLowerCase() || null;
}

/** The general limit is one budget per user. The credential limits are counted for each route. */
export function rateLimitKey(context: ExecutionContext, tracker: string, throttler: string): string {
  if (throttler === 'api') {
    return `rl:${throttler}:${tracker}`;
  }
  return `rl:${throttler}:${context.getClass().name}.${context.getHandler().name}:${tracker}`;
}

/** Without Redis nothing can be counted, so requests are refused rather than let through unlimited. */
export function redisThrottlerStorage(redis: Redis): ThrottlerStorage {
  const storage = new ThrottlerStorageRedisService(redis);
  return {
    increment: async (...args) => {
      try {
        return await storage.increment(...args);
      } catch (cause) {
        throw new AppError('SERVICE_UNAVAILABLE', { cause });
      }
    },
  };
}

export function throttlerOptions(storage: ThrottlerStorage): ThrottlerModuleOptions {
  const { api, auth } = RATE_LIMITS;
  const only = (policy: RateLimitPolicy) => (context: ExecutionContext) => policyOf(context) !== policy;

  return {
    storage,
    // `Retry-After` comes from the error instead, and the other limit headers aren't part of the API.
    setHeaders: false,
    generateKey: rateLimitKey,
    // The tracker is the user or the client address (`RateLimitGuard`), except where one says otherwise.
    throttlers: [
      { name: 'api', limit: api.perMinutePerUser, ttl: MINUTE_MS, skipIf: only('general') },
      { name: 'auth-ip-minute', limit: auth.perMinute, ttl: MINUTE_MS, skipIf: only('auth') },
      {
        name: 'auth-email-minute',
        limit: auth.perMinute,
        ttl: MINUTE_MS,
        skipIf: (context) => policyOf(context) !== 'auth' || emailOf(context) === null,
        // Hashed, so that Redis holds no email addresses.
        getTracker: (_req, context) =>
          createHash('sha256')
            .update(emailOf(context) ?? '')
            .digest('hex'),
      },
      { name: 'auth-ip-hour', limit: auth.perHourPerIp, ttl: HOUR_MS, skipIf: only('auth') },
    ],
  };
}
