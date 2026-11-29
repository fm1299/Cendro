import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

import { databaseEnvSchema, parseEnv } from './env.schema';

// The repository's `.env`, the same distance from `src/config` and from `dist/config`.
const ENV_FILE = resolve(__dirname, '../../../../.env');

/** Variables already set in the environment win over the file, which production doesn't have. */
export function loadEnvFile(): void {
  if (existsSync(ENV_FILE)) {
    process.loadEnvFile(ENV_FILE);
  }
}

/** For the database scripts, which need none of the API's other settings. */
export function loadDatabaseUrl(): string {
  loadEnvFile();
  return parseEnv(process.env, databaseEnvSchema).DATABASE_URL;
}
