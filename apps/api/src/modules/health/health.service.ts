import { Inject, Injectable } from '@nestjs/common';
import type { Redis } from 'ioredis';

import { AppError } from '../../common/errors/app-error';
import { type Database, pingDatabase } from '../../infra/db/client';
import { DB } from '../../infra/db/db.module';
import { REDIS } from '../../infra/redis/redis.module';

/** A probe has to answer before whoever sent it gives up. */
export const READINESS_TIMEOUT_MS = 3000;

/** Rejects, naming the dependency for the log, unless `ping` succeeds in time. */
async function answers(dependency: string, ping: () => Promise<unknown>): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  // A query on an open connection has no time limit of its own.
  const deadline = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error('No answer in time'));
    }, READINESS_TIMEOUT_MS);
  });
  try {
    await Promise.race([ping(), deadline]);
  } catch (cause) {
    throw new Error(`The ${dependency} did not answer`, { cause });
  } finally {
    clearTimeout(timer);
  }
}

@Injectable()
export class HealthService {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  async assertReady(): Promise<void> {
    try {
      await Promise.all([
        answers('database', () => pingDatabase(this.db)),
        answers('Redis server', () => this.redis.ping()),
      ]);
    } catch (cause) {
      throw new AppError('SERVICE_UNAVAILABLE', { cause });
    }
  }
}
