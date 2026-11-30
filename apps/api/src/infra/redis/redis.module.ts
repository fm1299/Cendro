import { Global, Inject, Logger, Module, type OnApplicationShutdown } from '@nestjs/common';
import { Redis } from 'ioredis';

import { ConfigModule, ENV } from '../../config/config.module';
import type { Env } from '../../config/env.schema';

/** Inject the client with `@Inject(REDIS) redis: Redis`. */
export const REDIS = Symbol('REDIS');

const TIMEOUT_MS = 5000;

/** Connects on first use, so the API can start, and answer liveness checks, without Redis. */
export function createRedis(url: string): Redis {
  const redis = new Redis(url, {
    lazyConnect: true,
    // Otherwise a request waits for 20 reconnection attempts while Redis is down.
    maxRetriesPerRequest: 1,
    connectTimeout: TIMEOUT_MS,
    commandTimeout: TIMEOUT_MS,
  });

  const logger = new Logger('Redis');
  let down = false;
  // Without a listener ioredis prints errors itself. One line per outage, not one per attempt.
  redis.on('error', (error) => {
    if (!down) {
      logger.error({ err: error }, 'Redis connection failed');
      down = true;
    }
  });
  redis.on('ready', () => {
    down = false;
  });
  return redis;
}

@Global()
@Module({
  imports: [ConfigModule],
  providers: [{ provide: REDIS, inject: [ENV], useFactory: (env: Env) => createRedis(env.REDIS_URL) }],
  exports: [REDIS],
})
export class RedisModule implements OnApplicationShutdown {
  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  async onApplicationShutdown(): Promise<void> {
    if (this.redis.status === 'ready') {
      await this.redis.quit();
      return;
    }
    // `quit` would wait for a connection that may never come.
    this.redis.disconnect();
  }
}
