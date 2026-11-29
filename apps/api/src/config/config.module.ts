import { Global, Module } from '@nestjs/common';

import { type Env, envSchema, parseEnv } from './env.schema';
import { loadEnvFile } from './load-env';

/** Inject the validated settings with `@Inject(ENV) env: Env`. */
export const ENV = Symbol('ENV');

function loadEnv(): Env {
  loadEnvFile();
  return parseEnv(process.env, envSchema);
}

@Global()
@Module({
  providers: [{ provide: ENV, useFactory: loadEnv }],
  exports: [ENV],
})
export class ConfigModule {}
