import 'reflect-metadata';

import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';

import { AppModule } from './app.module';
import { APP_OPTIONS, configureApp } from './app.setup';
import { ENV } from './config/config.module';
import type { Env } from './config/env.schema';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    ...APP_OPTIONS,
    // Otherwise a failed start exits while its error is still in the log buffer.
    abortOnError: false,
  });
  configureApp(app);

  const { API_PORT } = app.get<Env>(ENV);
  await app.listen(API_PORT);
  new Logger('Bootstrap').log(`Listening on port ${API_PORT}`);
}

bootstrap().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
