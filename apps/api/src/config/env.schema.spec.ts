import { describe, expect, it } from 'vitest';

import { parseEnv } from './env.schema';

describe('parseEnv', () => {
  it('applies defaults and ignores unrelated variables', () => {
    expect(parseEnv({ PATH: '/bin' })).toEqual({
      NODE_ENV: 'development',
      API_PORT: 3001,
      LOG_LEVEL: 'info',
    });
  });

  it('reads the port as a number', () => {
    expect(parseEnv({ API_PORT: '8080' }).API_PORT).toBe(8080);
  });

  it.each(['', '0', '65536', '80.5', 'abc'])('rejects the port %j', (API_PORT) => {
    expect(() => parseEnv({ API_PORT })).toThrow('API_PORT');
  });

  it('names every bad variable without repeating its value', () => {
    const parse = () => parseEnv({ NODE_ENV: 'hunter2', LOG_LEVEL: 'hunter2' });

    expect(parse).toThrow(/NODE_ENV[\s\S]*LOG_LEVEL/);
    expect(parse).not.toThrow(/hunter2/);
  });
});
