import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

import {
  CLIENT_IP_HEADER,
  CLIENT_IP_SIGNATURE_HEADER,
  signClientAddress,
} from '../src/common/throttling/bff-client-address';
import { createTestApi, type TestApi } from './support/api';

const SECRET = 'a-shared-secret-of-at-least-32-characters';

describe('rate limits behind the web app’s server', () => {
  let test: TestApi;

  beforeAll(async () => {
    test = await createTestApi({ redisDatabase: 7, env: { BFF_SECRET: SECRET } });
  });
  beforeEach(() => test.reset());
  afterAll(() => test.close());

  /** A sign-in from the web app's server, on behalf of the browser at `address`. */
  const wrongLogin = (email: string, headers: Record<string, string> = {}) =>
    test.api().post('/v1/auth/login').set(headers).send({ email, password: 'wrong password!' });

  const signed = (address: string) => ({
    [CLIENT_IP_HEADER]: address,
    [CLIENT_IP_SIGNATURE_HEADER]: signClientAddress(SECRET, address),
  });

  it('counts each browser separately, so that one cannot use up another’s attempts', async () => {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await wrongLogin(`a${attempt}@example.com`, signed('203.0.113.7')).expect(401);
    }

    await wrongLogin('a5@example.com', signed('203.0.113.7')).expect(429);
    await wrongLogin('a5@example.com', signed('203.0.113.8')).expect(401);
  });

  it('counts the connection when the address is not signed, so it cannot be forged', async () => {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await wrongLogin(`b${attempt}@example.com`, { [CLIENT_IP_HEADER]: `198.51.100.${attempt}` }).expect(
        401,
      );
    }

    await wrongLogin('b5@example.com', { [CLIENT_IP_HEADER]: '198.51.100.99' }).expect(429);
  });

  it('counts the connection when the signature is for another address', async () => {
    const forged = (address: string) => ({
      [CLIENT_IP_HEADER]: address,
      [CLIENT_IP_SIGNATURE_HEADER]: signClientAddress(SECRET, '203.0.113.1'),
    });
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await wrongLogin(`c${attempt}@example.com`, forged(`198.51.100.${attempt}`)).expect(401);
    }

    await wrongLogin('c5@example.com', forged('198.51.100.99')).expect(429);
  });
});
