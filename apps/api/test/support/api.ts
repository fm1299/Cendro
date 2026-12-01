/** Boots the whole application on its own database, for tests that drive it over HTTP. */
import { randomUUID } from 'node:crypto';

import { authResponseSchema } from '@expenses/shared';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { Redis } from 'ioredis';
import request from 'supertest';
import { inject } from 'vitest';

import { AppModule } from '../../src/app.module';
import { APP_OPTIONS, configureApp } from '../../src/app.setup';
import { ENV } from '../../src/config/config.module';
import { seedDefaultCategories } from '../../src/infra/db/seed/default-categories';
import { REDIS } from '../../src/infra/redis/redis.module';
import { testEnv } from './env';
import { createTestDatabase } from './test-db';

export type TestUser = {
  id: string;
  refreshToken: string;
  /** Supertest, with this user's access token. */
  get: (path: string) => request.Test;
  post: (path: string, body?: object) => request.Test;
  patch: (path: string, body: object) => request.Test;
  delete: (path: string, body?: object) => request.Test;
};

/**
 * `redisDatabase` is the file's own, because `reset` empties it. `env` adds settings the app is configured with.
 */
export async function createTestApi({
  redisDatabase,
  env = {},
}: {
  redisDatabase: number;
  env?: Record<string, string>;
}) {
  const database = await createTestDatabase();
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(ENV)
    .useValue(
      testEnv({
        LOG_LEVEL: 'silent',
        DATABASE_URL: database.url,
        REDIS_URL: `${inject('redisUrl')}/${redisDatabase}`,
        SMTP_HOST: inject('smtpHost'),
        SMTP_PORT: String(inject('smtpPort')),
        ...env,
      }),
    )
    .compile();
  const app = module.createNestApplication<NestExpressApplication>(APP_OPTIONS);
  configureApp(app);
  await app.init();
  const redis = app.get<Redis>(REDIS);

  const api = () => request(app.getHttpServer());

  async function register(): Promise<TestUser> {
    const response = await api()
      .post('/v1/auth/register')
      .send({
        email: `${randomUUID()}@example.com`,
        password: 'correct horse battery',
        defaultCurrency: 'PEN',
        timeZone: 'America/Lima',
      })
      .expect(201);
    const { user, tokens } = authResponseSchema.parse(response.body);
    const as = (call: request.Test) => call.auth(tokens.accessToken, { type: 'bearer' });

    return {
      id: user.id,
      refreshToken: tokens.refreshToken,
      get: (path) => as(api().get(`/v1${path}`)),
      post: (path, body) => as(api().post(`/v1${path}`)).send(body),
      patch: (path, body) => as(api().patch(`/v1${path}`)).send(body),
      delete: (path, body) => {
        const call = as(api().delete(`/v1${path}`));
        return body ? call.send(body) : call;
      },
    };
  }

  return {
    app,
    database,
    api,
    register,
    /** For tests that make more requests than a minute allows. */
    forgetRateLimits: async () => {
      await redis.flushdb();
    },
    /** Empties the database and the rate limit counters, then restores what `db:seed` provides. */
    reset: async () => {
      await database.reset();
      await redis.flushdb();
      await seedDefaultCategories(database.db);
    },
    close: async () => {
      await app.close();
      await database.close();
    },
  };
}

export type TestApi = Awaited<ReturnType<typeof createTestApi>>;
