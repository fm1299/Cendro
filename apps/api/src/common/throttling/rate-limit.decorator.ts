import { SetMetadata } from '@nestjs/common';

/**
 * `general` is the per-user limit every route has. `auth` is the strict one for routes that check or create
 * credentials, and `none` is for health checks.
 */
export type RateLimitPolicy = 'general' | 'auth' | 'none';

export const RATE_LIMIT_POLICY = 'rate-limit:policy';

export const AuthRateLimit = () => SetMetadata(RATE_LIMIT_POLICY, 'auth' satisfies RateLimitPolicy);

export const NoRateLimit = () => SetMetadata(RATE_LIMIT_POLICY, 'none' satisfies RateLimitPolicy);
