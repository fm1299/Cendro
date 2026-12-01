import { randomUUID } from 'node:crypto';

import { authResponseSchema } from '@expenses/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createTestApi, type TestApi } from './support/api';
import { expectNoMail, tokenIn, waitForMail } from './support/mailpit';

const OLD_PASSWORD = 'correct horse battery';
const NEW_PASSWORD = 'staple battery horse 42';

describe('password reset', () => {
  let test: TestApi;

  beforeAll(async () => {
    test = await createTestApi({ redisDatabase: 11, env: { APP_ORIGIN: 'https://app.example.com' } });
  });

  beforeEach(async () => {
    await test.reset();
  });

  afterAll(async () => {
    await test.close();
  });

  /** An account with an address of its own, so that its mail can be told from the others'. */
  async function createAccount() {
    const email = `${randomUUID()}@example.com`;
    const response = await test
      .api()
      .post('/v1/auth/register')
      .send({ email, password: OLD_PASSWORD, defaultCurrency: 'PEN', timeZone: 'America/Lima' })
      .expect(201);
    const { user, tokens } = authResponseSchema.parse(response.body);
    return { email, id: user.id, refreshToken: tokens.refreshToken };
  }

  const forgot = (email: string) => test.api().post('/v1/auth/password/forgot').send({ email });
  const reset = (token: string, newPassword = NEW_PASSWORD) =>
    test.api().post('/v1/auth/password/reset').send({ token, newPassword });
  const login = (email: string, password: string) =>
    test.api().post('/v1/auth/login').send({ email, password });

  /** Asks for a reset and reads the token out of the email. */
  async function requestToken(email: string, emails = 1): Promise<string> {
    await forgot(email).expect(202);
    const mails = await waitForMail(email, emails);
    const latest = mails.at(-1);
    if (!latest) {
      throw new Error('No email arrived');
    }
    return tokenIn(latest);
  }

  describe('asking for a link', () => {
    it('sends an email with a link to the web app, and answers 202', async () => {
      const { email } = await createAccount();

      const response = await forgot(email);

      expect(response.status).toBe(202);
      expect(response.text).toBe('');
      const [mail] = await waitForMail(email);
      expect(mail).toMatchObject({ to: email, subject: 'Reset your password' });
      expect(mail?.from).toBe('no-reply@expenses.localhost');
      expect(mail?.text).toMatch(/https:\/\/app\.example\.com\/reset-password#token=[A-Za-z0-9_-]{43}/);
      expect(mail?.html).toContain('href="https://app.example.com/reset-password#token=');
      expect(mail?.text).toContain('works once, for 1 hour');
    });

    it('answers 202 for an address with no account, and sends nothing', async () => {
      const email = `${randomUUID()}@example.com`;

      const response = await forgot(email);

      expect(response.status).toBe(202);
      expect(response.text).toBe('');
      await expectNoMail(email);
    });

    it('answers the same way whether there is an account or not', async () => {
      const { email } = await createAccount();

      const known = await forgot(email);
      const unknown = await forgot(`${randomUUID()}@example.com`);

      expect(known.status).toBe(unknown.status);
      expect(known.text).toBe(unknown.text);
      expect(known.headers['content-type']).toBe(unknown.headers['content-type']);
    });

    it('finds the account whatever the case of the address', async () => {
      const { email } = await createAccount();

      await forgot(email.toUpperCase()).expect(202);

      await waitForMail(email);
    });

    it('sends nothing to an account that is disabled', async () => {
      const { email, id } = await createAccount();
      await test.database.pool.query(`UPDATE users SET status = 'disabled' WHERE id = $1`, [id]);

      await forgot(email).expect(202);

      await expectNoMail(email);
    });

    it('stores only a hash of the token', async () => {
      const { email, id } = await createAccount();
      const token = await requestToken(email);

      const { rows } = await test.database.pool.query<{ token_hash: string; expires_at: Date }>(
        `SELECT token_hash, expires_at FROM password_reset_tokens WHERE user_id = $1`,
        [id],
      );

      expect(rows).toHaveLength(1);
      expect(rows[0]?.token_hash).toMatch(/^[0-9a-f]{64}$/);
      expect(rows[0]?.token_hash).not.toContain(token);
      const minutes = ((rows[0]?.expires_at.getTime() ?? 0) - Date.now()) / 60_000;
      expect(minutes).toBeGreaterThan(58);
      expect(minutes).toBeLessThanOrEqual(60);
    });

    it('lets only the newest link work', async () => {
      const { email } = await createAccount();
      const first = await requestToken(email);
      const second = await requestToken(email, 2);

      expect(second).not.toBe(first);
      await reset(first).expect(422);
      await reset(second).expect(204);
    });

    it('limits how often a link can be asked for', async () => {
      const { email } = await createAccount();
      for (let attempt = 0; attempt < 5; attempt += 1) {
        await forgot(email).expect(202);
      }

      const response = await forgot(email);

      expect(response.status).toBe(429);
      expect(response.body).toMatchObject({ code: 'RATE_LIMITED' });
      expect(Number(response.headers['retry-after'])).toBeGreaterThan(0);
    });

    it('asks for an address', async () => {
      await forgot('not an email').expect(422);
      await test.api().post('/v1/auth/password/forgot').send({}).expect(422);
    });
  });

  describe('choosing a new password', () => {
    it('sets it: the new one signs in, and the old one does not', async () => {
      const { email } = await createAccount();
      const token = await requestToken(email);

      await reset(token).expect(204);

      await login(email, NEW_PASSWORD).expect(200);
      const old = await login(email, OLD_PASSWORD).expect(401);
      expect(old.body).toMatchObject({ code: 'INVALID_CREDENTIALS' });
    });

    it('works once', async () => {
      const { email } = await createAccount();
      const token = await requestToken(email);
      await reset(token).expect(204);

      const again = await reset(token, 'another password 99').expect(422);

      expect(again.body).toMatchObject({ code: 'VALIDATION_FAILED', errors: [{ path: 'token' }] });
      await login(email, NEW_PASSWORD).expect(200);
      await login(email, 'another password 99').expect(401);
    });

    it('lets one of two requests with the same link win', async () => {
      const { email } = await createAccount();
      const token = await requestToken(email);

      const results = await Promise.all([
        reset(token, 'first password 1234'),
        reset(token, 'second password 5678'),
      ]);

      expect(results.map(({ status }) => status).sort()).toEqual([204, 422]);
    });

    it('refuses a link that has expired', async () => {
      const { email, id } = await createAccount();
      const token = await requestToken(email);
      await test.database.pool.query(
        `UPDATE password_reset_tokens SET expires_at = now() - interval '1 minute' WHERE user_id = $1`,
        [id],
      );

      const response = await reset(token).expect(422);

      expect(response.body).toMatchObject({ code: 'VALIDATION_FAILED', errors: [{ path: 'token' }] });
      await login(email, OLD_PASSWORD).expect(200);
    });

    it('refuses a link that was never issued', async () => {
      const { email } = await createAccount();
      await requestToken(email);

      const response = await reset('A'.repeat(43)).expect(422);

      expect(response.body).toMatchObject({ errors: [{ path: 'token', code: 'invalid_token' }] });
      await login(email, OLD_PASSWORD).expect(200);
    });

    it('ends every session, on every device', async () => {
      const { email, refreshToken: firstDevice } = await createAccount();
      const second = authResponseSchema.parse((await login(email, OLD_PASSWORD).expect(200)).body);
      const token = await requestToken(email);

      await reset(token).expect(204);

      await test.api().post('/v1/auth/refresh').send({ refreshToken: firstDevice }).expect(401);
      await test
        .api()
        .post('/v1/auth/refresh')
        .send({ refreshToken: second.tokens.refreshToken })
        .expect(401);
    });

    it('does not touch the sessions of anyone else', async () => {
      const { email } = await createAccount();
      const other = await createAccount();
      const token = await requestToken(email);

      await reset(token).expect(204);

      await test.api().post('/v1/auth/refresh').send({ refreshToken: other.refreshToken }).expect(200);
    });

    it('stores a hash of the password, not the password', async () => {
      const { email, id } = await createAccount();
      await reset(await requestToken(email)).expect(204);

      const { rows } = await test.database.pool.query<{ password_hash: string }>(
        `SELECT password_hash FROM users WHERE id = $1`,
        [id],
      );

      expect(rows[0]?.password_hash).toMatch(/^\$argon2id\$/);
      expect(rows[0]?.password_hash).not.toContain(NEW_PASSWORD);
    });

    it.each([
      ['a password that is too short', 'short', 'too_small'],
      ['a password that is too common', 'password1234', 'common_password'],
    ])('refuses %s, and the link still works afterwards', async (_name, password, code) => {
      const { email } = await createAccount();
      const token = await requestToken(email);

      const response = await reset(token, password).expect(422);

      expect(response.body).toMatchObject({
        code: 'VALIDATION_FAILED',
        errors: [{ path: 'newPassword', code }],
      });
      await reset(token).expect(204);
    });

    it('asks for both the link and the password', async () => {
      await test.api().post('/v1/auth/password/reset').send({ newPassword: NEW_PASSWORD }).expect(422);
      await test.api().post('/v1/auth/password/reset').send({ token: 'x' }).expect(422);
    });

    it('can be done from a signed-out browser, with no token at all', async () => {
      const { email } = await createAccount();
      const token = await requestToken(email);

      await test.api().post('/v1/auth/password/reset').send({ token, newPassword: NEW_PASSWORD }).expect(204);
    });
  });
});
