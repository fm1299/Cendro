import { type Env, envSchema, parseEnv } from '../../src/config/env.schema';

/** Settings for a test app. What a test doesn't set points nowhere. */
export function testEnv(overrides: Record<string, string> = {}): Env {
  return parseEnv(
    {
      NODE_ENV: 'test',
      DATABASE_URL: 'postgresql://nobody@127.0.0.1:1/none',
      REDIS_URL: 'redis://127.0.0.1:1',
      JWT_SECRET: 'test-secret-that-is-at-least-32-characters',
      ...overrides,
    },
    envSchema,
  );
}
