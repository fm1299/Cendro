import type { IncomingMessage, ServerResponse } from 'node:http';

import { Module } from '@nestjs/common';
import { LoggerModule as PinoModule } from 'nestjs-pino';
import type { Options } from 'pino-http';

import { ConfigModule, ENV } from '../../config/config.module';
import type { Env } from '../../config/env.schema';
import { redactLogObject } from './redact';

type AccessLogRequest = IncomingMessage & { originalUrl?: string; route?: { path?: unknown } };
type AccessLogResponse = ServerResponse & { locals?: { errorCode?: string } };

/** One line per request: never headers, bodies or query strings, which can hold secrets or personal data. */
function accessLog(req: AccessLogRequest, res: AccessLogResponse, value: { latencyMs?: number }) {
  const path = (req.originalUrl ?? req.url ?? '').split('?')[0];
  const pattern = req.route?.path;

  return {
    method: req.method,
    // The route pattern groups requests; unknown routes only have their path.
    route: typeof pattern === 'string' && !pattern.includes('*') ? pattern : path,
    status: res.statusCode,
    latencyMs: value.latencyMs,
    code: res.locals?.errorCode,
    userId: req.context?.userId,
  };
}

/** Only these fields, because libraries attach request bodies and query parameters to their errors. */
function serializeError(error: { type?: string; message?: string; stack?: string; code?: unknown }) {
  // Anything can be thrown, and a bare string has none of these fields.
  if (typeof error !== 'object') {
    return { message: String(error) };
  }
  return { type: error.type, message: error.message, stack: error.stack, code: error.code };
}

export function pinoHttpOptions(level: Env['LOG_LEVEL']): Options {
  return {
    level,
    // Log lines carry the request id, not the request.
    quietReqLogger: true,
    quietResLogger: true,
    customAttributeKeys: { reqId: 'requestId', responseTime: 'latencyMs' },
    customLogLevel: (_req, res) => (res.statusCode >= 500 ? 'error' : 'info'),
    customSuccessMessage: () => 'request completed',
    customErrorMessage: () => 'request failed',
    customSuccessObject: (req, res, value: { latencyMs?: number }) => accessLog(req, res, value),
    customErrorObject: (req, res, _error, value: { latencyMs?: number }) => accessLog(req, res, value),
    serializers: { err: serializeError },
    formatters: { log: redactLogObject },
  };
}

@Module({
  imports: [
    PinoModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ENV],
      useFactory: (env: Env) => ({ pinoHttp: [pinoHttpOptions(env.LOG_LEVEL), process.stdout] }),
    }),
  ],
})
export class LoggerModule {}
