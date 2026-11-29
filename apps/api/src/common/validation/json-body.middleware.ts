import { BODY_LIMITS } from '@expenses/shared';
import { json, type NextFunction, type Request, type RequestHandler, type Response } from 'express';

import { AppError } from '../errors/app-error';

/** Request bodies are JSON only, so any other content type is rejected rather than ignored. */
export function requireJsonContentType(req: Request, _res: Response, next: NextFunction): void {
  const hasBody =
    req.headers['transfer-encoding'] !== undefined || Number(req.headers['content-length'] ?? 0) > 0;

  if (hasBody && !req.is('application/json')) {
    next(new AppError('MALFORMED_REQUEST', { detail: 'Send the body as application/json.' }));
    return;
  }
  next();
}

export const parseJsonBody: RequestHandler = json({ limit: BODY_LIMITS.jsonBytes });
