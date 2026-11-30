import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { AppModule } from '../src/app.module';
import { APP_OPTIONS, configureApp } from '../src/app.setup';
import { ENV } from '../src/config/config.module';
import { testEnv } from './support/env';

describe('without Redis', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ENV)
      .useValue(testEnv({ LOG_LEVEL: 'silent' }))
      .compile();
    app = module.createNestApplication<NestExpressApplication>(APP_OPTIONS);
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('still answers the liveness check', async () => {
    await request(app.getHttpServer()).get('/v1/health').expect(200);
  });

  it('refuses what it cannot rate limit', async () => {
    const response = await request(app.getHttpServer())
      .post('/v1/auth/login')
      .send({ email: 'ana@example.com', password: 'correct horse battery' });

    expect(response.status).toBe(503);
    expect(response.body).toMatchObject({ code: 'SERVICE_UNAVAILABLE' });
    expect(response.text).not.toMatch(/ECONNREFUSED|redis/i);
  });
});
