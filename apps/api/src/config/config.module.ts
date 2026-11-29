import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

import { Global, Module } from '@nestjs/common';

import { type Env, parseEnv } from './env.schema';

/** Inject the validated settings with `@Inject(ENV) env: Env`. */
export const ENV = Symbol('ENV');

// The repository's `.env`, the same distance from `src/config` and from `dist/config`.
const ENV_FILE = resolve(__dirname, '../../../../.env');

function loadEnv(): Env {
  // Variables already set in the environment win over the file, which production doesn't have.
  if (existsSync(ENV_FILE)) {
    process.loadEnvFile(ENV_FILE);
  }
  return parseEnv(process.env);
}

@Global()
@Module({
  providers: [{ provide: ENV, useFactory: loadEnv }],
  exports: [ENV],
})
export class ConfigModule {}
