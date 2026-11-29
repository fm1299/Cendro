import express from 'express';
import { pinoHttp } from 'pino-http';
import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { requestIdMiddleware } from '../context/request-id.middleware';
import { pinoHttpOptions } from './logger.module';

type Line = Record<string, unknown>;

/** Runs one request through the real middleware and returns what it logged. */
async function logsFor(path: string): Promise<{ lines: Line[]; raw: string }> {
  let raw = '';
  const app = express();
  app.use(requestIdMiddleware);
  app.use(pinoHttp(pinoHttpOptions('info'), { write: (text: string) => void (raw += text) }));
  app.use(express.json());

  app.post('/things/:id', (req, res) => {
    req.log.info(
      {
        password: 'SECRET-1',
        nested: { list: [{ refreshToken: 'SECRET-2', newPassword: 'SECRET-3' }] },
        headers: { authorization: 'SECRET-4', cookie: 'SECRET-5' },
        parsedResult: { total: 'SECRET-6' },
        messages: ['SECRET-7'],
        text: 'SECRET-8',
        tokensIn: 120,
        tokensOut: 30,
        createdAt: new Date('2026-06-15T00:00:00Z'),
      },
      'details',
    );
    res.sendStatus(204);
  });
  app.get('/threw-text', (req, res) => {
    req.log.error({ err: 'it was only text' }, 'Unhandled error');
    res.sendStatus(500);
  });
  app.get('/broken', (req, res) => {
    const error = Object.assign(new Error('query failed'), { params: ['SECRET-9'], body: 'SECRET-10' });
    req.log.error({ err: error }, 'Unhandled error');
    res.locals.errorCode = 'INTERNAL';
    res.sendStatus(500);
  });

  const call = path.startsWith('/things') ? request(app).post(path) : request(app).get(path);
  await call
    .set('X-Request-Id', 'req-7')
    .set('Authorization', 'Bearer SECRET-11')
    .send({ password: 'SECRET-12' });

  const lines = raw
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line) as Line);
  return { lines, raw };
}

describe('pinoHttpOptions', () => {
  it('writes one access line with the route pattern and no headers, body or query', async () => {
    const { lines, raw } = await logsFor('/things/42?token=SECRET-13');
    const access = lines.at(-1);

    expect(access).toMatchObject({
      level: 30,
      requestId: 'req-7',
      method: 'POST',
      route: '/things/:id',
      status: 204,
      msg: 'request completed',
    });
    expect(access?.latencyMs).toEqual(expect.any(Number));
    expect(access).not.toHaveProperty('req');
    expect(access).not.toHaveProperty('res');
    expect(raw).not.toContain('SECRET');
  });

  it('redacts sensitive keys at any depth but keeps token counts', async () => {
    const { lines } = await logsFor('/things/42');

    expect(lines[0]).toMatchObject({
      requestId: 'req-7',
      password: '[redacted]',
      nested: { list: [{ refreshToken: '[redacted]', newPassword: '[redacted]' }] },
      headers: { authorization: '[redacted]', cookie: '[redacted]' },
      parsedResult: '[redacted]',
      messages: '[redacted]',
      text: '[redacted]',
      tokensIn: 120,
      tokensOut: 30,
      createdAt: '2026-06-15T00:00:00.000Z',
    });
  });

  it('keeps a thrown value that is not an Error', async () => {
    const { lines } = await logsFor('/threw-text');

    expect(lines[0]?.err).toEqual({ message: 'it was only text' });
  });

  it('logs server errors at error level, with the stack but none of the error’s data', async () => {
    const { lines, raw } = await logsFor('/broken');

    expect(lines[0]?.err).toMatchObject({ message: 'query failed' });
    expect(lines[0]?.err).toHaveProperty('stack');
    expect(lines.at(-1)).toMatchObject({ level: 50, status: 500, code: 'INTERNAL', route: '/broken' });
    expect(raw).not.toContain('SECRET');
  });
});
