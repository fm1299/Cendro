import { authResponseSchema, meSchema, RATE_LIMITS, refreshResponseSchema } from '@expenses/shared';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { eq, isNull, sql } from 'drizzle-orm';
import type { Redis } from 'ioredis';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';

import { AppModule } from '../src/app.module';
import { APP_OPTIONS, configureApp } from '../src/app.setup';
import { ENV } from '../src/config/config.module';
import { refreshTokens, users, userSyncState } from '../src/infra/db/schema';
import { REDIS } from '../src/infra/redis/redis.module';
import { testEnv } from './support/env';
import { createTestDatabase, type TestDatabase } from './support/test-db';

const PASSWORD = 'correct horse battery';

describe('auth', () => {
  let database: TestDatabase;
  let app: NestExpressApplication;
  let redis: Redis;

  const api = () => request(app.getHttpServer());

  const registration = {
    email: 'ana@example.com',
    password: PASSWORD,
    defaultCurrency: 'PEN',
    timeZone: 'America/Lima',
  };
  const credentials = { email: registration.email, password: PASSWORD };

  async function register(overrides: Partial<typeof registration> = {}) {
    const response = await api()
      .post('/v1/auth/register')
      .send({ ...registration, ...overrides })
      .expect(201);
    return authResponseSchema.parse(response.body);
  }

  const login = (body: object = credentials) => api().post('/v1/auth/login').send(body);
  const refresh = (refreshToken: string) => api().post('/v1/auth/refresh').send({ refreshToken });
  const getMe = (accessToken: string) => api().get('/v1/me').auth(accessToken, { type: 'bearer' });

  async function rotate(refreshToken: string) {
    const response = await refresh(refreshToken).expect(200);
    return refreshResponseSchema.parse(response.body).tokens;
  }

  /** Moves every rotation into the past, rather than waiting out the grace window. */
  const ageRotations = (seconds: number) =>
    database.db.execute(
      sql`UPDATE refresh_tokens SET revoked_at = revoked_at - make_interval(secs => ${seconds})`,
    );

  const activeTokens = () => database.db.select().from(refreshTokens).where(isNull(refreshTokens.revokedAt));

  beforeAll(async () => {
    database = await createTestDatabase();
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ENV)
      .useValue(
        testEnv({
          LOG_LEVEL: 'silent',
          DATABASE_URL: database.url,
          REDIS_URL: `${inject('redisUrl')}/1`,
        }),
      )
      .compile();
    app = module.createNestApplication<NestExpressApplication>(APP_OPTIONS);
    configureApp(app);
    await app.init();
    redis = app.get<Redis>(REDIS);
  });

  beforeEach(async () => {
    await database.reset();
    await redis.flushdb();
  });

  afterAll(async () => {
    await app.close();
    await database.close();
  });

  it('registers, logs in and reads the profile', async () => {
    const registered = await register();
    const response = await login({ ...credentials, email: 'ANA@example.com' }).expect(200);
    const { user, tokens } = authResponseSchema.parse(response.body);
    const me = await getMe(tokens.accessToken).expect(200);

    expect(user).toEqual(registered.user);
    expect(meSchema.strict().parse(me.body)).toEqual(user);
    expect(user).toMatchObject({
      email: 'ana@example.com',
      defaultCurrency: 'PEN',
      timeZone: 'America/Lima',
      locale: 'en',
      aiEnabled: false,
      budgetThresholds: [80, 100],
    });
  });

  it('creates the user and the sync state, storing no password or token', async () => {
    const { user, tokens } = await register();

    const [row] = await database.db.select().from(users).where(eq(users.id, user.id));
    const state = await database.db.select().from(userSyncState);
    const sessions = await database.db.select().from(refreshTokens);

    expect(row?.passwordHash).toMatch(/^\$argon2id\$/);
    expect(state).toEqual([{ userId: user.id, lastVersion: 0 }]);
    expect(sessions).toHaveLength(1);
    expect(JSON.stringify([row, sessions])).not.toContain(PASSWORD);
    expect(JSON.stringify(sessions)).not.toContain(tokens.refreshToken);
  });

  it('refuses a registered email, in any case, and creates nothing', async () => {
    await register();

    const response = await api()
      .post('/v1/auth/register')
      .send({ ...registration, email: 'Ana@Example.com' });

    expect(response.status).toBe(409);
    expect(response.body).toMatchObject({ code: 'EMAIL_TAKEN' });
    expect(await database.db.select().from(userSyncState)).toHaveLength(1);
  });

  it.each([
    ['a short password', { password: 'short' }, 'password'],
    ['a common password', { password: 'password1234' }, 'password'],
    ['an unknown currency', { defaultCurrency: 'ZZZ' }, 'defaultCurrency'],
    ['an unknown time zone', { timeZone: 'Mars/Olympus' }, 'timeZone'],
  ])('rejects registering with %s', async (_name, change, path) => {
    const response = await api()
      .post('/v1/auth/register')
      .send({ ...registration, ...change });

    expect(response.status).toBe(422);
    expect(response.body).toMatchObject({ code: 'VALIDATION_FAILED', errors: [{ path }] });
  });

  it('answers a wrong password and an unknown email identically', async () => {
    await register();

    const wrong = await login({ ...credentials, password: 'wrong password!' });
    const unknown = await login({ ...credentials, email: 'nobody@example.com' });

    const withoutId = (body: unknown) => ({ ...(body as object), requestId: '' });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body).toMatchObject({ code: 'INVALID_CREDENTIALS' });
    expect(withoutId(unknown.body)).toEqual(withoutId(wrong.body));
  });

  it('tells a disabled account so, and ends its session at the next refresh', async () => {
    const { tokens } = await register();
    await database.db.update(users).set({ status: 'disabled' });

    const response = await login();

    expect(response.status).toBe(403);
    expect(response.body).toMatchObject({ code: 'ACCOUNT_DISABLED' });
    await refresh(tokens.refreshToken).expect(401);
    expect(await activeTokens()).toEqual([]);
  });

  describe('access tokens', () => {
    it.each([
      ['no header', ''],
      ['another scheme', 'Basic YW5hOnB3'],
      ['a made-up token', 'Bearer made.up.token'],
    ])('are required: %s gets 401', async (_name, header) => {
      const response = await api().get('/v1/me').set('Authorization', header);

      expect(response.status).toBe(401);
      expect(response.body).toMatchObject({ code: 'UNAUTHENTICATED' });
    });

    it('stop working for a deleted account', async () => {
      const { tokens } = await register();
      await database.db.delete(users);

      await getMe(tokens.accessToken).expect(401);
    });
  });

  describe('refresh', () => {
    it('rotates the token and keeps the new access token working', async () => {
      const { tokens } = await register();

      const next = await rotate(tokens.refreshToken);

      expect(next.refreshToken).not.toBe(tokens.refreshToken);
      await getMe(next.accessToken).expect(200);
      expect(await activeTokens()).toHaveLength(1);
      await rotate(next.refreshToken);
    });

    it('lets concurrent refreshes within the grace window all succeed', async () => {
      const { tokens } = await register();
      const fiveTimes = <T>(call: () => Promise<T>) => Promise.all(Array.from({ length: 5 }, call));
      // Opens the database connections first, or the requests would take turns waiting for them.
      await fiveTimes(async () => await refresh('made-up').expect(401));

      const results = await fiveTimes(() => rotate(tokens.refreshToken));

      const [replacement = '', ...others] = new Set(results.map((result) => result.refreshToken));
      expect(others).toEqual([]);
      expect(await activeTokens()).toHaveLength(1);
      await rotate(replacement);
    });

    it('revokes the family when a token is reused after the grace window', async () => {
      const { tokens } = await register();
      const other = authResponseSchema.parse((await login()).body).tokens;
      const next = await rotate(tokens.refreshToken);
      await ageRotations(31);

      const reused = await refresh(tokens.refreshToken);

      expect(reused.status).toBe(401);
      expect(reused.body).toMatchObject({ code: 'UNAUTHENTICATED' });
      await refresh(next.refreshToken).expect(401);
      // The user's other session is a different family.
      await rotate(other.refreshToken);
    });

    it('leaves nothing usable when reuse and rotation happen at once', async () => {
      const { tokens } = await register();
      let latest = (await rotate(tokens.refreshToken)).refreshToken;
      await ageRotations(31);

      const [, rotation] = await Promise.all([refresh(tokens.refreshToken), refresh(latest)]);
      if (rotation.status === 200) {
        latest = refreshResponseSchema.parse(rotation.body).tokens.refreshToken;
      }

      expect(await activeTokens()).toEqual([]);
      await refresh(latest).expect(401);
    });

    it('refuses a token it never issued', async () => {
      await refresh('made-up').expect(401);
    });
  });

  describe('logout', () => {
    const logout = (accessToken: string, refreshToken: string) =>
      api().post('/v1/auth/logout').auth(accessToken, { type: 'bearer' }).send({ refreshToken });

    it('ends the session', async () => {
      const { tokens } = await register();

      await logout(tokens.accessToken, tokens.refreshToken).expect(204);

      await refresh(tokens.refreshToken).expect(401);
      await logout(tokens.accessToken, tokens.refreshToken).expect(204);
    });

    it('needs an access token', async () => {
      const { tokens } = await register();

      await api().post('/v1/auth/logout').send({ refreshToken: tokens.refreshToken }).expect(401);
      await rotate(tokens.refreshToken);
    });

    it('cannot end another user’s session', async () => {
      const ana = await register();
      const bo = await register({ email: 'bo@example.com' });

      await logout(bo.tokens.accessToken, ana.tokens.refreshToken).expect(204);

      await rotate(ana.tokens.refreshToken);
    });
  });

  describe('rate limits', () => {
    const wrongLogin = (email: string) => login({ email, password: 'wrong password!' });

    it('answers the sixth login in a minute with 429 and Retry-After', async () => {
      for (let attempt = 0; attempt < 5; attempt += 1) {
        await wrongLogin(registration.email).expect(401);
      }

      const sixth = await wrongLogin(registration.email);

      expect(sixth.status).toBe(429);
      const retryAfter = Number(sixth.headers['retry-after']);
      expect(retryAfter).toBeGreaterThan(0);
      expect(retryAfter).toBeLessThanOrEqual(60);
      expect(sixth.body).toMatchObject({
        code: 'RATE_LIMITED',
        details: { retryAfterSeconds: retryAfter },
      });
      // The limit is per route.
      await register();
    });

    it('ignores X-Forwarded-For when no proxy is trusted', async () => {
      for (let attempt = 0; attempt < 5; attempt += 1) {
        await wrongLogin(`a${attempt}@example.com`).set('X-Forwarded-For', `10.0.0.${attempt}`);
      }

      await wrongLogin('a5@example.com').set('X-Forwarded-For', '10.0.0.5').expect(429);
    });

    it('counts attempts on one email, however it is typed', async () => {
      // Every request here comes from one address, so its counters are cleared between attempts.
      const forgetAddress = async () => {
        const keys = await redis.keys('*auth-ip-*');
        if (keys.length > 0) {
          await redis.del(...keys);
        }
      };
      const spellings = ['ana@example.com', 'ANA@example.com', ' Ana@example.com'];

      for (const email of [...spellings, 'ana@EXAMPLE.com', 'ana@example.com']) {
        await forgetAddress();
        await wrongLogin(email).expect(401);
      }
      await forgetAddress();

      await wrongLogin('ana@example.com').expect(429);
      await wrongLogin('bo@example.com').expect(401);
      expect((await redis.keys('*')).join()).not.toContain('@');
    });

    it('limits signed-in requests per user', async () => {
      const ana = await register();
      const bo = await register({ email: 'bo@example.com' });
      await getMe(ana.tokens.accessToken).expect(200);
      const [key = ''] = await redis.keys(`*rl:api:user:${ana.user.id}*hits`);
      await redis.set(key, RATE_LIMITS.api.perMinutePerUser, 'KEEPTTL');

      await getMe(ana.tokens.accessToken).expect(429);
      await getMe(bo.tokens.accessToken).expect(200);
    });

    it('does not apply to the liveness check', async () => {
      await api().get('/v1/health').expect(200);

      expect(await redis.keys('*')).toEqual([]);
    });
  });

  it('documents the routes and their schemas', async () => {
    const response = await api().get('/v1/openapi.json').expect(200);

    expect(response.body).toMatchObject({
      paths: {
        '/v1/auth/register': { post: { responses: { 201: {} } } },
        '/v1/auth/login': { post: { responses: { 200: {} } } },
        '/v1/auth/refresh': { post: { responses: { 200: {} } } },
        '/v1/auth/logout': { post: { security: [{ bearer: [] }] } },
        '/v1/me': { get: { security: [{ bearer: [] }] } },
      },
      components: {
        schemas: {
          RegisterDto: { required: ['email', 'password', 'defaultCurrency', 'timeZone'] },
        },
      },
    });
  });
});
