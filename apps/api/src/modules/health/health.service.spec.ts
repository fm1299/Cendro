import type { Redis } from 'ioredis';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Database } from '../../infra/db/client';
import { HealthService, READINESS_TIMEOUT_MS } from './health.service';

const answers = () => Promise.resolve('ok');
const fails = () => Promise.reject(new Error('refused'));
const hangs = () => new Promise<never>(() => undefined);

function service(database: () => Promise<unknown>, redis: () => Promise<unknown>) {
  return new HealthService({ execute: database } as unknown as Database, { ping: redis } as unknown as Redis);
}

describe('readiness', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('passes when both answer, leaving no timer behind', async () => {
    vi.useFakeTimers();

    await expect(service(answers, answers).assertReady()).resolves.toBeUndefined();

    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([
    ['the database', fails, answers, 'The database did not answer'],
    ['Redis', answers, fails, 'The Redis server did not answer'],
  ])('fails when %s does, naming it in the logged cause', async (_name, database, redis, message) => {
    await expect(service(database, redis).assertReady()).rejects.toMatchObject({
      code: 'SERVICE_UNAVAILABLE',
      detail: undefined,
      cause: { message },
    });
  });

  it.each([
    ['the database', hangs, answers],
    ['Redis', answers, hangs],
  ])('gives up on %s when it never answers', async (_name, database, redis) => {
    vi.useFakeTimers();
    const ready = expect(service(database, redis).assertReady()).rejects.toMatchObject({
      code: 'SERVICE_UNAVAILABLE',
    });

    await vi.advanceTimersByTimeAsync(READINESS_TIMEOUT_MS);

    await ready;
  });
});
