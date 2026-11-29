import { describe, expect, it } from 'vitest';

import { databaseEnvSchema, envSchema, parseEnv } from './env.schema';

const DATABASE_URL = 'postgresql://app:secret@127.0.0.1:5433/app';

const parse = (source: Record<string, string>) => parseEnv({ DATABASE_URL, ...source }, envSchema);

describe('parseEnv', () => {
  it('applies defaults and ignores unrelated variables', () => {
    expect(parse({ PATH: '/bin' })).toEqual({
      NODE_ENV: 'development',
      API_PORT: 3001,
      LOG_LEVEL: 'info',
      DATABASE_URL,
    });
  });

  it('reads the port as a number', () => {
    expect(parse({ API_PORT: '8080' }).API_PORT).toBe(8080);
  });

  it.each(['', '0', '65536', '80.5', 'abc'])('rejects the port %j', (API_PORT) => {
    expect(() => parse({ API_PORT })).toThrow('API_PORT');
  });

  it('requires a database URL', () => {
    expect(() => parseEnv({}, envSchema)).toThrow('DATABASE_URL');
  });

  it.each(['', 'localhost:5432', 'mysql://127.0.0.1/app'])('rejects the database URL %j', (url) => {
    expect(() => parse({ DATABASE_URL: url })).toThrow('DATABASE_URL');
  });

  it('accepts the short scheme and connection options', () => {
    const url = 'postgres://app:secret@db.example.com/app?sslmode=require';

    expect(parse({ DATABASE_URL: url }).DATABASE_URL).toBe(url);
  });

  it('reads only the database URL for the database scripts', () => {
    expect(parseEnv({ DATABASE_URL, API_PORT: 'abc' }, databaseEnvSchema)).toEqual({ DATABASE_URL });
  });

  it('names every bad variable without repeating its value', () => {
    const attempt = () =>
      parse({ NODE_ENV: 'hunter2', LOG_LEVEL: 'hunter2', DATABASE_URL: 'mysql://app:hunter2@db/app' });

    expect(attempt).toThrow(/NODE_ENV[\s\S]*LOG_LEVEL[\s\S]*DATABASE_URL/);
    expect(attempt).not.toThrow(/hunter2/);
  });
});
