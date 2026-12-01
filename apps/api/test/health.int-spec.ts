import { problemDetailsSchema } from '@expenses/shared';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { AppModule } from '../src/app.module';
import { APP_OPTIONS, configureApp } from '../src/app.setup';
import { ENV } from '../src/config/config.module';
import { testEnv } from './support/env';
import { createTestDatabase } from './support/test-db';

async function boot(urls: Record<string, string>): Promise<NestExpressApplication> {
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(ENV)
    // What isn't given points nowhere.
    .useValue(testEnv({ LOG_LEVEL: 'silent', ...urls }))
    .compile();
  const app = module.createNestApplication<NestExpressApplication>(APP_OPTIONS);
  configureApp(app);
  await app.init();
  return app;
}

describe('readiness', () => {
  let database: Awaited<ReturnType<typeof createTestDatabase>>;

  beforeAll(async () => {
    database = await createTestDatabase();
  });

  afterAll(async () => {
    await database.close();
  });

  it('is 200 when the database and Redis answer', async () => {
    const app = await boot({ DATABASE_URL: database.url, REDIS_URL: inject('redisUrl') });

    // No token: whoever probes a deployment has none.
    const response = await request(app.getHttpServer()).get('/v1/health/ready');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok' });
    await app.close();
  });

  it.each(['the database', 'Redis'])(
    'is 503 when %s is unreachable, though liveness is not',
    async (down) => {
      const app = await boot(
        down === 'Redis' ? { DATABASE_URL: database.url } : { REDIS_URL: inject('redisUrl') },
      );

      const response = await request(app.getHttpServer()).get('/v1/health/ready');

      expect(response.status).toBe(503);
      expect(problemDetailsSchema.parse(response.body)).toMatchObject({ code: 'SERVICE_UNAVAILABLE' });
      // Which one failed, and why, is for the log.
      expect(response.text).not.toMatch(/ECONNREFUSED|redis|database|postgres/i);
      await request(app.getHttpServer()).get('/v1/health').expect(200);
      await app.close();
    },
  );
});
