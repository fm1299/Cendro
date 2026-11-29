import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { getRequestContext } from './request-context';
import { requestIdMiddleware } from './request-id.middleware';

const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

const app = express();
app.use(requestIdMiddleware);
app.use(express.json());
app.all('/', async (req, res) => {
  await new Promise((resolve) => setImmediate(resolve));
  res.json({ context: getRequestContext()?.requestId, request: req.context?.requestId });
});

describe('requestIdMiddleware', () => {
  it('generates a UUIDv7, echoes it and keeps it across async work', async () => {
    const response = await request(app).get('/');
    const id = response.headers['x-request-id'];

    expect(id).toMatch(UUID_V7);
    expect(response.body).toEqual({ context: id, request: id });
  });

  it('keeps the context after the body has been read', async () => {
    const response = await request(app)
      .post('/')
      .set('X-Request-Id', 'client-id.1')
      .send({ padding: 'a'.repeat(50_000) });

    expect(response.body).toEqual({ context: 'client-id.1', request: 'client-id.1' });
  });

  it.each(['has spaces', 'a'.repeat(129), '{"forged":true}'])('replaces the id %j', async (sent) => {
    const response = await request(app).get('/').set('X-Request-Id', sent);

    expect(response.headers['x-request-id']).toMatch(UUID_V7);
  });

  it('gives concurrent requests their own context', async () => {
    const ids = ['a', 'b', 'c', 'd'];
    const responses = await Promise.all(ids.map((id) => request(app).get('/').set('X-Request-Id', id)));

    expect(responses.map((response) => (response.body as { context: string }).context)).toEqual(ids);
  });

  it('has no context outside a request', () => {
    expect(getRequestContext()).toBeUndefined();
  });
});
