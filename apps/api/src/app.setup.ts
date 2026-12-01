import type { NestApplicationOptions } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';

import { requestIdMiddleware } from './common/context/request-id.middleware';
import { bffClientAddress } from './common/throttling/bff-client-address';
import { ENV } from './config/config.module';
import type { Env } from './config/env.schema';
import { setupOpenApi } from './openapi';

/** Options the app has to be created with. The body parser is added by `AppModule` instead. */
export const APP_OPTIONS = {
  bodyParser: false,
  bufferLogs: true,
} satisfies NestApplicationOptions;

/** Everything applied to the app outside `AppModule`, shared by `main.ts` and the tests. */
export function configureApp(app: NestExpressApplication): void {
  app.useLogger(app.get(Logger));
  // First, so that every response and log line has a request id, even for routes that don't exist.
  app.use(requestIdMiddleware);
  app.use(helmet());
  // Decides which address `req.ip` is, and so who a rate limit counts.
  const { TRUST_PROXY, BFF_SECRET } = app.get<Env>(ENV);
  app.set('trust proxy', TRUST_PROXY);
  if (BFF_SECRET) {
    app.use(bffClientAddress(BFF_SECRET));
  }
  app.setGlobalPrefix('v1');
  app.enableShutdownHooks();
  setupOpenApi(app);
}
