import { describe, expect, it } from 'vitest';

import { databaseEnvSchema, envSchema, parseEnv } from './env.schema';

const DATABASE_URL = 'postgresql://app:secret@127.0.0.1:5433/app';

const REDIS_URL = 'redis://127.0.0.1:6379';
const JWT_SECRET = 's'.repeat(32);
const required = { DATABASE_URL, REDIS_URL, JWT_SECRET };

const parse = (source: Record<string, string>) => parseEnv({ ...required, ...source }, envSchema);

describe('parseEnv', () => {
  it('applies defaults and ignores unrelated variables', () => {
    expect(parse({ PATH: '/bin' })).toEqual({
      NODE_ENV: 'development',
      API_PORT: 3001,
      LOG_LEVEL: 'info',
      ...required,
      TRUST_PROXY: 0,
      APP_ORIGIN: 'http://localhost:3000',
      MAIL_FROM: 'Expenses <no-reply@expenses.localhost>',
      SMTP_PORT: 1025,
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

  it.each(['', '127.0.0.1:6379', 'http://127.0.0.1'])('rejects the Redis URL %j', (url) => {
    expect(() => parse({ REDIS_URL: url })).toThrow('REDIS_URL');
  });

  it.each(['JWT_SECRET', 'JWT_SECRET_PREVIOUS', 'BFF_SECRET'])(
    'wants at least 32 characters in %s',
    (name) => {
      expect(() => parse({ [name]: 's'.repeat(31) })).toThrow(name);
    },
  );

  it('refuses the placeholder secret in production only', () => {
    const placeholder = { JWT_SECRET: 'local-only-placeholder-secret-of-at-least-32-characters' };

    expect(parse(placeholder).JWT_SECRET).toBe(placeholder.JWT_SECRET);
    expect(() => parse({ ...placeholder, NODE_ENV: 'production' })).toThrow('JWT_SECRET');
  });

  it('refuses the placeholder BFF secret in production only', () => {
    const placeholder = { BFF_SECRET: 'local-only-placeholder-bff-secret-of-at-least-32-characters' };

    expect(parse(placeholder).BFF_SECRET).toBe(placeholder.BFF_SECRET);
    expect(() => parse({ ...placeholder, NODE_ENV: 'production' })).toThrow('BFF_SECRET');
    const configured = { NODE_ENV: 'production', RESEND_API_KEY: 're_123' };
    expect(parse({ ...configured, BFF_SECRET: 'b'.repeat(32) }).BFF_SECRET).toBe('b'.repeat(32));
  });

  it('needs a way to send email in production', () => {
    const production = { NODE_ENV: 'production' };

    expect(() => parse(production)).toThrow('RESEND_API_KEY');
    expect(parse({ ...production, RESEND_API_KEY: 're_123' }).RESEND_API_KEY).toBe('re_123');
    expect(parse({ ...production, SMTP_HOST: 'smtp.example.com' }).SMTP_HOST).toBe('smtp.example.com');
  });

  it('reads the address of the web app and the mail settings', () => {
    const env = parse({
      APP_ORIGIN: 'https://app.example.com',
      MAIL_FROM: 'Support <help@example.com>',
      SMTP_HOST: '127.0.0.1',
      SMTP_PORT: '2525',
    });

    expect(env).toMatchObject({
      APP_ORIGIN: 'https://app.example.com',
      MAIL_FROM: 'Support <help@example.com>',
      SMTP_HOST: '127.0.0.1',
      SMTP_PORT: 2525,
    });
    expect(() => parse({ APP_ORIGIN: 'app.example.com' })).toThrow('APP_ORIGIN');
    expect(() => parse({ SMTP_PORT: '0' })).toThrow('SMTP_PORT');
  });

  it('reads the number of trusted proxies', () => {
    expect(parse({ TRUST_PROXY: '2' }).TRUST_PROXY).toBe(2);
    expect(() => parse({ TRUST_PROXY: 'true' })).toThrow('TRUST_PROXY');
  });

  it('names every bad variable without repeating its value', () => {
    const attempt = () =>
      parse({ NODE_ENV: 'hunter2', LOG_LEVEL: 'hunter2', DATABASE_URL: 'mysql://app:hunter2@db/app' });

    expect(attempt).toThrow(/NODE_ENV[\s\S]*LOG_LEVEL[\s\S]*DATABASE_URL/);
    expect(attempt).not.toThrow(/hunter2/);
  });
});
