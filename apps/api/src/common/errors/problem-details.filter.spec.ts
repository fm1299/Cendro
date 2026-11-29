import { createTagSchema, ERROR_CODES, problemDetailsSchema } from '@expenses/shared';
import { Logger, NotFoundException } from '@nestjs/common';
import { ExecutionContextHost } from '@nestjs/core/helpers/execution-context-host';
import express, { type NextFunction, type Request, type Response } from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { requestIdMiddleware } from '../context/request-id.middleware';
import { parseJsonBody } from '../validation/json-body.middleware';
import { AppError } from './app-error';
import { ProblemDetailsFilter } from './problem-details.filter';

/** A small Express app whose handler throws, with real body-parser errors reaching the filter. */
function appThatThrows(thrown: () => unknown) {
  const filter = new ProblemDetailsFilter();
  const app = express();
  app.use(requestIdMiddleware);
  app.use(parseJsonBody);
  app.all('/', () => {
    throw thrown();
  });
  // Express recognises an error handler by its four parameters.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  app.use((error: unknown, req: Request, res: Response, _next: NextFunction) => {
    filter.catch(error, new ExecutionContextHost([req, res]));
  });
  return app;
}

const respondTo = (thrown: unknown) => request(appThatThrows(() => thrown)).get('/');

const logError = vi.fn();

beforeEach(() => {
  logError.mockReset();
  vi.spyOn(Logger.prototype, 'error').mockImplementation(logError);
});

describe('ProblemDetailsFilter', () => {
  it('renders an AppError with its status, detail and data', async () => {
    const response = await respondTo(
      new AppError('VERSION_CONFLICT', { detail: 'The expense changed.', details: { current: 4 } }),
    ).set('X-Request-Id', 'req-1');

    expect(response.status).toBe(409);
    expect(response.headers['content-type']).toBe('application/problem+json; charset=utf-8');
    expect(response.body).toEqual({
      type: 'about:blank',
      title: 'Version conflict',
      status: 409,
      code: 'VERSION_CONFLICT',
      detail: 'The expense changed.',
      requestId: 'req-1',
      details: { current: 4 },
    });
  });

  it.each(ERROR_CODES)('produces a valid problem for %s', async (code) => {
    const response = await respondTo(new AppError(code));

    expect(problemDetailsSchema.parse(response.body)).toMatchObject({ code, status: response.status });
  });

  it('sets Retry-After from retryAfterSeconds', async () => {
    const response = await respondTo(new AppError('RATE_LIMITED', { details: { retryAfterSeconds: 12.2 } }));

    expect(response.headers['retry-after']).toBe('13');
  });

  it('renders a ZodError as VALIDATION_FAILED with field paths', async () => {
    const error = createTagSchema.safeParse({ id: 'nope', name: '' }).error;
    const response = await respondTo(error);

    expect(response.status).toBe(422);
    expect(response.body).toMatchObject({
      code: 'VALIDATION_FAILED',
      errors: [
        { path: 'id', code: 'invalid_format' },
        { path: 'name', code: 'too_small' },
      ],
    });
  });

  it('hides everything about an unknown error and logs it', async () => {
    const error = new Error('connect failed: password=hunter2');
    const response = await respondTo(error);

    expect(response.status).toBe(500);
    expect(response.body).toMatchObject({ code: 'INTERNAL', detail: 'An unexpected error occurred.' });
    expect(response.text).not.toMatch(/hunter2|connect failed|\bat /);
    expect(logError).toHaveBeenCalledWith(expect.objectContaining({ err: error }), 'Unhandled error');
  });

  it('does not send the data of an INTERNAL AppError', async () => {
    const response = await respondTo(
      new AppError('INTERNAL', { detail: 'table users is corrupt', details: { table: 'users' } }),
    );

    expect(response.text).not.toContain('users');
  });

  it('does not log expected client errors as unhandled', async () => {
    await respondTo(new AppError('NOT_FOUND'));

    expect(logError).not.toHaveBeenCalled();
  });

  it('renders malformed JSON as MALFORMED_REQUEST without quoting it', async () => {
    const response = await request(appThatThrows(() => new Error('not reached')))
      .post('/')
      .set('Content-Type', 'application/json')
      .send('{"password":"hunter2"');

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ code: 'MALFORMED_REQUEST' });
    expect(response.text).not.toContain('hunter2');
  });

  it('renders an oversized body as PAYLOAD_TOO_LARGE', async () => {
    const response = await request(appThatThrows(() => new Error('not reached')))
      .post('/')
      .send({ note: 'a'.repeat(600 * 1024) });

    expect(response.status).toBe(413);
    expect(response.body).toMatchObject({ code: 'PAYLOAD_TOO_LARGE' });
  });

  it('maps Nest exceptions by status and drops their messages', async () => {
    const response = await respondTo(new NotFoundException('Cannot GET /secret-path'));

    expect(response.body).toMatchObject({ code: 'NOT_FOUND', status: 404 });
    expect(response.text).not.toContain('secret-path');
  });

  it('treats other libraries’ status codes as internal errors', async () => {
    const response = await respondTo(Object.assign(new Error('upstream quota'), { status: 429 }));

    expect(response.body).toMatchObject({ code: 'INTERNAL', status: 500 });
  });
});
