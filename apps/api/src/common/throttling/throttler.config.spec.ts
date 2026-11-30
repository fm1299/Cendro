import { ThrottlerStorageRedisService } from '@nest-lab/throttler-storage-redis';
import type { ExecutionContext } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { describe, expect, it, vi } from 'vitest';

import { AuthRateLimit, NoRateLimit } from './rate-limit.decorator';
import { rateLimitKey, redisThrottlerStorage, throttlerOptions } from './throttler.config';

class Routes {
  @AuthRateLimit()
  login() {
    return null;
  }

  list() {
    return null;
  }

  @NoRateLimit()
  health() {
    return null;
  }
}

function request(handler: 'login' | 'list' | 'health', body?: unknown) {
  return {
    getHandler: () => Object.getOwnPropertyDescriptor(Routes.prototype, handler)?.value as unknown,
    getClass: () => Routes,
    switchToHttp: () => ({ getRequest: () => ({ body }) }),
  } as unknown as ExecutionContext;
}

const storage = { increment: () => Promise.reject(new Error('unused')) };
const options = throttlerOptions(storage);
const throttlers = Array.isArray(options) ? options : options.throttlers;

/** The limits that count a request, as `name limit/seconds`. */
function applied(context: ExecutionContext) {
  return throttlers
    .filter((throttler) => !throttler.skipIf?.(context))
    .map(({ name, limit, ttl }) => `${name} ${String(limit)}/${Number(ttl) / 1000}`);
}

describe('rate limits', () => {
  it('limits credential routes per address and per email', () => {
    expect(applied(request('login', { email: 'ana@example.com' }))).toEqual([
      'auth-ip-minute 5/60',
      'auth-email-minute 5/60',
      'auth-ip-hour 30/3600',
    ]);
  });

  it.each([undefined, 'text', null, {}, { email: 5 }, { email: '  ' }])(
    'has no email limit for the body %j',
    (body) => {
      expect(applied(request('login', body))).toEqual(['auth-ip-minute 5/60', 'auth-ip-hour 30/3600']);
    },
  );

  it('gives other routes the general limit, and some none', () => {
    expect(applied(request('list'))).toEqual(['api 300/60']);
    expect(applied(request('health'))).toEqual([]);
  });

  it('counts an email however it is typed, without storing it', async () => {
    const tracker = throttlers.find(({ name }) => name === 'auth-email-minute')?.getTracker;
    const track = (email: string) => tracker?.({}, request('login', { email }));

    const key = await track('ana@example.com');

    expect(key).toMatch(/^[0-9a-f]{64}$/);
    expect(await track('  ANA@Example.com ')).toBe(key);
    expect(await track('bo@example.com')).not.toBe(key);
  });

  it('shares the general budget between routes but not the credential ones', () => {
    expect(rateLimitKey(request('list'), 'user:1', 'api')).toBe('rl:api:user:1');
    expect(rateLimitKey(request('login'), 'ip:::1', 'auth-ip-minute')).toBe(
      'rl:auth-ip-minute:Routes.login:ip:::1',
    );
  });

  it('refuses requests with SERVICE_UNAVAILABLE when Redis fails', async () => {
    vi.spyOn(ThrottlerStorageRedisService.prototype, 'increment').mockRejectedValue(new Error('closed'));

    await expect(redisThrottlerStorage({} as Redis).increment('key', 1, 1, 1, 'api')).rejects.toMatchObject({
      code: 'SERVICE_UNAVAILABLE',
    });
  });
});
