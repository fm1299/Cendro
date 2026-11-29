import type { IncomingMessage, ServerResponse } from 'node:http';

import { v7 as uuidv7 } from 'uuid';

import { type RequestContext, runWithRequestContext } from './request-context';

// A client's id is echoed and logged, so only short, plain ids are accepted.
const ACCEPTED_ID = /^[A-Za-z0-9._:-]{1,128}$/;

/**
 * Gives every request an id, echoes it as `X-Request-Id` and opens the request context. It has to run before
 * every other middleware.
 */
export function requestIdMiddleware(req: IncomingMessage, res: ServerResponse, next: () => void): void {
  const header = req.headers['x-request-id'];
  const requestId = typeof header === 'string' && ACCEPTED_ID.test(header) ? header : uuidv7();
  const context: RequestContext = { requestId };

  // pino-http takes its request id from `req.id`.
  req.id = requestId;
  req.context = context;
  res.setHeader('X-Request-Id', requestId);
  runWithRequestContext(context, next);
}
