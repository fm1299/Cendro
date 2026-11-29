import { createTagSchema, problemDetailsSchema } from '@expenses/shared';
import { Body, Controller, Get, Module, Post } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { createZodDto } from 'nestjs-zod';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { AppModule } from '../src/app.module';
import { APP_OPTIONS, configureApp } from '../src/app.setup';
import { getRequestContext } from '../src/common/context/request-context';
import { ENV } from '../src/config/config.module';
import { envSchema, parseEnv } from '../src/config/env.schema';

class ProbeDto extends createZodDto(createTagSchema) {}

/** Routes that exist only in this test, to reach behaviour no real endpoint has yet. */
@Controller('probe')
class ProbeController {
  @Post()
  create(@Body() body: ProbeDto) {
    return { body, requestId: getRequestContext()?.requestId };
  }

  @Post('unchecked')
  unchecked(@Body() body: unknown) {
    return body;
  }

  @Get('broken')
  broken(): never {
    throw new Error('connect failed: password=hunter2');
  }
}

@Module({ controllers: [ProbeController] })
class ProbeModule {}

describe('API bootstrap', () => {
  let app: NestExpressApplication;
  let logs = '';
  const write = process.stdout.write.bind(process.stdout);

  const api = () => request(app.getHttpServer());
  const id = '01890a5d-ac96-774b-bcce-b302099a8057';

  beforeAll(async () => {
    // Replaced by hand, because `restoreMocks` would undo a spy before the first test.
    process.stdout.write = (chunk: string | Uint8Array) => {
      logs += String(chunk);
      return true;
    };
    const module = await Test.createTestingModule({ imports: [AppModule, ProbeModule] })
      .overrideProvider(ENV)
      .useValue(
        parseEnv(
          // Nothing here queries the database, so it points nowhere.
          { NODE_ENV: 'test', LOG_LEVEL: 'info', DATABASE_URL: 'postgresql://nobody@127.0.0.1:1/none' },
          envSchema,
        ),
      )
      .compile();
    app = module.createNestApplication<NestExpressApplication>(APP_OPTIONS);
    configureApp(app);
    await app.init();
  });

  beforeEach(() => {
    logs = '';
  });

  afterAll(async () => {
    await app.close();
    process.stdout.write = write;
  });

  /** The access line is written when the response finishes, just after the client has it. */
  const flushLogs = () => new Promise((resolve) => setTimeout(resolve, 20));

  it('answers the liveness check', async () => {
    const response = await api().get('/v1/health');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok' });
  });

  it.each(['/v1/nope', '/nope', '/health'])('answers %s with a problem+json 404', async (path) => {
    const response = await api().get(path);

    expect(response.status).toBe(404);
    expect(response.headers['content-type']).toContain('application/problem+json');
    expect(problemDetailsSchema.parse(response.body)).toMatchObject({
      code: 'NOT_FOUND',
      requestId: response.headers['x-request-id'],
    });
  });

  it('echoes the client’s request id into the response and the log', async () => {
    const response = await api().get('/v1/nope?q=SECRET-QUERY').set('X-Request-Id', 'from-client');
    await flushLogs();

    expect(response.headers['x-request-id']).toBe('from-client');
    expect(JSON.parse(logs)).toMatchObject({
      requestId: 'from-client',
      route: '/v1/nope',
      status: 404,
      code: 'NOT_FOUND',
    });
    expect(logs).not.toContain('SECRET');
  });

  it('logs the route pattern of a matched request', async () => {
    await api().get('/v1/health');
    await flushLogs();

    expect(JSON.parse(logs)).toMatchObject({ method: 'GET', route: '/v1/health', status: 200 });
  });

  it.each([
    ['malformed JSON', 'application/json', '{"password":"SECRET-BODY"', 400, 'MALFORMED_REQUEST'],
    ['a form body', 'application/x-www-form-urlencoded', 'a=SECRET-BODY', 400, 'MALFORMED_REQUEST'],
    ['plain text', 'text/plain', 'SECRET-BODY', 400, 'MALFORMED_REQUEST'],
    ['an unknown charset', 'application/json; charset=latin9', '{}', 415, 'UNSUPPORTED_MEDIA_TYPE'],
    ['a body over 512 KB', 'application/json', `"${'a'.repeat(600 * 1024)}"`, 413, 'PAYLOAD_TOO_LARGE'],
  ])('rejects %s and logs it without the body', async (_name, type, body, status, code) => {
    const response = await api().post('/v1/probe').set('Content-Type', type).send(body);
    await flushLogs();

    expect(response.status).toBe(status);
    expect(response.body).toMatchObject({ code, requestId: response.headers['x-request-id'] });
    expect(JSON.parse(logs)).toMatchObject({ status, code });
    expect(logs).not.toContain('SECRET');
  });

  it('validates a body with the shared schema', async () => {
    const response = await api().post('/v1/probe').send({ id: 'nope', name: '' });

    expect(response.status).toBe(422);
    expect(response.body).toMatchObject({
      code: 'VALIDATION_FAILED',
      errors: [{ path: 'id' }, { path: 'name' }],
    });
  });

  it('hands the parsed body to the handler, inside the request context', async () => {
    const response = await api()
      .post('/v1/probe')
      .set('X-Request-Id', 'ctx-1')
      .send({ id, name: ' travel ', userId: 'someone-else' });

    expect(response.status).toBe(201);
    expect(response.body).toEqual({ body: { id, name: 'travel' }, requestId: 'ctx-1' });
  });

  it('fails a handler that takes a body without a schema', async () => {
    const response = await api().post('/v1/probe/unchecked').send({ anything: true });

    expect(response.status).toBe(500);
    expect(response.body).toMatchObject({ code: 'INTERNAL' });
  });

  it('hides an unexpected error from the client and logs its stack with the request id', async () => {
    const response = await api().get('/v1/probe/broken').set('X-Request-Id', 'broken-1');
    await flushLogs();

    expect(response.status).toBe(500);
    expect(response.text).not.toMatch(/hunter2|connect failed|stack/);

    const [error, access] = logs
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line) as Record<string, unknown>);
    expect(error).toMatchObject({ level: 50, requestId: 'broken-1', msg: 'Unhandled error' });
    expect(error?.err).toHaveProperty('stack');
    expect(access).toMatchObject({ level: 50, status: 500, route: '/v1/probe/broken' });
  });

  it('sends security headers and no CORS permission', async () => {
    const response = await api().get('/v1/health').set('Origin', 'https://evil.example');

    expect(response.headers).toHaveProperty('content-security-policy');
    expect(response.headers).toHaveProperty('strict-transport-security');
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers).not.toHaveProperty('x-powered-by');
    expect(response.headers).not.toHaveProperty('access-control-allow-origin');
  });

  it('serves the OpenAPI document and Swagger UI', async () => {
    const document = await api().get('/v1/openapi.json');
    const docs = await api().get('/v1/docs');

    expect(document.body).toMatchObject({
      paths: { '/v1/health': { get: { responses: { 200: {} } } } },
      components: { schemas: { HealthDto: { required: ['status'] } } },
    });
    expect(docs.status).toBe(200);
    expect(docs.text).toContain('swagger-ui');
  });
});
