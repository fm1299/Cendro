import { describe, expect, it } from 'vitest';

import { readServerEnv } from './env';

describe('readServerEnv', () => {
  it('has defaults for local development', () => {
    expect(readServerEnv({})).toEqual({
      apiUrl: 'http://localhost:3001',
      bffSecret: undefined,
      appOrigin: undefined,
      trustedProxies: 0,
    });
  });

  it('reads every setting, keeping only the origin of the URLs', () => {
    const env = readServerEnv({
      API_URL: 'https://api.example.com/v1/',
      BFF_SECRET: 's'.repeat(32),
      APP_ORIGIN: 'https://app.example.com/dashboard',
      WEB_TRUST_PROXY: '1',
    });

    expect(env).toEqual({
      apiUrl: 'https://api.example.com',
      bffSecret: 's'.repeat(32),
      appOrigin: 'https://app.example.com',
      trustedProxies: 1,
    });
  });

  it('treats a setting left empty as not set', () => {
    expect(readServerEnv({ API_URL: '', BFF_SECRET: '', APP_ORIGIN: '', WEB_TRUST_PROXY: '' })).toEqual(
      readServerEnv({}),
    );
  });

  it('names a bad variable without repeating its value', () => {
    const attempt = () => readServerEnv({ BFF_SECRET: 'hunter2', WEB_TRUST_PROXY: 'many' });

    expect(attempt).toThrow(/BFF_SECRET[\s\S]*WEB_TRUST_PROXY/);
    expect(attempt).not.toThrow(/hunter2/);
  });
});
