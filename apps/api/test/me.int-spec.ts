import { type Me, meSchema } from '@expenses/shared';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { createTestApi, type TestApi, type TestUser } from './support/api';
import { createCategory, createExpense, createTag } from './support/factories';

const PASSWORD = 'correct horse battery';

describe('the account', () => {
  let test: TestApi;
  let user: TestUser;

  beforeAll(async () => {
    test = await createTestApi({ redisDatabase: 10 });
  });

  beforeEach(async () => {
    await test.reset();
    user = await test.register();
  });

  afterAll(async () => {
    await test.close();
  });

  async function me(of: TestUser = user): Promise<Me> {
    return meSchema.parse((await of.get('/me').expect(200)).body);
  }

  const update = (body: object, of: TestUser = user) => of.patch('/me', body);

  describe('changing settings', () => {
    it('changes what it is given and keeps the rest', async () => {
      const before = await me();

      const response = await update({ timeZone: 'Europe/Madrid', budgetThresholds: [50, 90, 100] }).expect(
        200,
      );

      expect(meSchema.parse(response.body)).toEqual({
        ...before,
        timeZone: 'Europe/Madrid',
        budgetThresholds: [50, 90, 100],
      });
      expect(await me()).toEqual(meSchema.parse(response.body));
    });

    it('changes the default currency and the language', async () => {
      await update({ defaultCurrency: 'EUR', locale: 'es-PE' }).expect(200);

      expect(await me()).toMatchObject({ defaultCurrency: 'EUR', locale: 'es-PE' });
    });

    it('changes nothing when told nothing', async () => {
      const before = await me();

      await update({}).expect(200);

      expect(await me()).toEqual(before);
    });

    it.each([
      [{ timeZone: '-05:00' }, 'timeZone'],
      [{ timeZone: 'Mars/Olympus' }, 'timeZone'],
      [{ defaultCurrency: 'PESOS' }, 'defaultCurrency'],
      [{ locale: '!!' }, 'locale'],
      [{ budgetThresholds: [] }, 'budgetThresholds'],
      [{ budgetThresholds: [80, 80] }, 'budgetThresholds'],
      [{ budgetThresholds: [0] }, 'budgetThresholds.0'],
      [{ aiConsent: false }, 'aiConsent'],
    ])('refuses %j', async (body, path) => {
      const response = await update(body).expect(422);

      expect(response.body).toMatchObject({ code: 'VALIDATION_FAILED', errors: [{ path }] });
    });

    it('cannot change who the account is, whatever is sent', async () => {
      const before = await me();

      await update({ email: 'someone@else.example', role: 'admin', id: crypto.randomUUID() }).expect(200);

      expect(await me()).toEqual(before);
    });

    it('converts what is entered afterwards into the new default currency, and leaves older expenses as they were', async () => {
      const older = await createExpense(user, { amountMinor: 1000 });
      await update({ defaultCurrency: 'EUR' }).expect(200);

      const newer = await createExpense(user, { amountMinor: 1000, currency: 'EUR' });

      expect(older).toMatchObject({ defaultCurrency: 'PEN', fxSource: 'identity' });
      expect(newer).toMatchObject({ defaultCurrency: 'EUR', fxSource: 'identity', amountDefaultMinor: 1000 });
      const stillOlder = await user.get(`/expenses/${older.id}`).expect(200);
      expect(stillOlder.body).toMatchObject({ defaultCurrency: 'PEN', amountDefaultMinor: 1000 });
    });

    it('needs a signed-in user', async () => {
      await test.api().patch('/v1/me').send({}).expect(401);
    });
  });

  describe('AI consent', () => {
    it('refuses to turn AI on without consent', async () => {
      const response = await update({ aiEnabled: true }).expect(403);

      expect(response.body).toMatchObject({ code: 'AI_DISABLED' });
      expect(await me()).toMatchObject({ aiEnabled: false, aiConsentAt: null });
    });

    it('turns AI on with consent, and records when it was given', async () => {
      const response = await update({ aiEnabled: true, aiConsent: true }).expect(200);

      const account = meSchema.parse(response.body);
      expect(account.aiEnabled).toBe(true);
      expect(account.aiConsentAt).not.toBeNull();
      expect(Math.abs(Date.now() - new Date(account.aiConsentAt ?? 0).getTime())).toBeLessThan(10_000);
    });

    it('lets AI be turned off and on again, without asking for the consent again', async () => {
      await update({ aiEnabled: true, aiConsent: true }).expect(200);
      const { aiConsentAt } = await me();

      await update({ aiEnabled: false }).expect(200);
      await update({ aiEnabled: true }).expect(200);
      await update({ aiConsent: true }).expect(200);

      expect(await me()).toMatchObject({ aiEnabled: true, aiConsentAt });
    });

    it('can record consent without turning AI on', async () => {
      await update({ aiConsent: true }).expect(200);

      const account = await me();
      expect(account.aiEnabled).toBe(false);
      expect(account.aiConsentAt).not.toBeNull();
    });

    it('lets AI be turned off without consent', async () => {
      await update({ aiEnabled: false }).expect(200);
    });
  });

  describe('deleting the account', () => {
    async function userTables(): Promise<string[]> {
      const { rows } = await test.database.pool.query<{ table_name: string }>(
        `SELECT DISTINCT table_name FROM information_schema.columns
          WHERE table_schema = 'public' AND column_name = 'user_id' ORDER BY table_name`,
      );
      return rows.map(({ table_name }) => table_name);
    }

    async function rowsOf(userId: string): Promise<Record<string, number>> {
      const counts: Record<string, number> = {};
      for (const table of await userTables()) {
        const { rows } = await test.database.pool.query<{ n: string }>(
          `SELECT count(*) AS n FROM "${table}" WHERE user_id = $1`,
          [userId],
        );
        counts[table] = Number(rows[0]?.n);
      }
      const { rows } = await test.database.pool.query<{ n: string }>(
        `SELECT count(*) AS n FROM users WHERE id = $1`,
        [userId],
      );
      counts.users = Number(rows[0]?.n);
      return counts;
    }

    async function fill(of: TestUser) {
      const category = await createCategory(of, { name: 'Pets' });
      const tag = await createTag(of, { name: 'trip' });
      await createExpense(of, { categoryId: category.id, tagIds: [tag.id] });
      await createExpense(of, { merchant: 'Kiosk' });
    }

    it('removes everything the user owns, from every table, when the password is right', async () => {
      await fill(user);
      const other = await test.register();
      await fill(other);
      const before = await rowsOf(user.id);
      expect(before).toMatchObject({
        users: 1,
        expenses: 2,
        tags: 1,
        refresh_tokens: 1,
        user_sync_state: 1,
      });
      expect(Object.keys(before)).toEqual(expect.arrayContaining(['categories', 'expenses', 'tags']));

      await user.delete('/me', { password: PASSWORD }).expect(204);

      const after = await rowsOf(user.id);
      expect(Object.entries(after).filter(([, count]) => count !== 0)).toEqual([]);
      expect(await rowsOf(other.id)).toMatchObject({ users: 1, expenses: 2, tags: 1 });
      const { rows } = await test.database.pool.query<{ n: string }>(
        `SELECT count(*) AS n FROM expense_tags WHERE expense_id IN (SELECT id FROM expenses WHERE user_id = $1)`,
        [user.id],
      );
      expect(Number(rows[0]?.n)).toBe(0);
    });

    it('refuses a wrong password and deletes nothing', async () => {
      await fill(user);
      const before = await rowsOf(user.id);

      const response = await user.delete('/me', { password: 'not the password!' }).expect(401);

      expect(response.body).toMatchObject({ code: 'INVALID_CREDENTIALS' });
      expect(await rowsOf(user.id)).toEqual(before);
      await me();
    });

    it('asks for the password', async () => {
      await user.delete('/me', {}).expect(422);
      await user.delete('/me', { password: '' }).expect(422);
      await me();
    });

    it('ends every session: the account cannot sign in, refresh or be reached with a token that was issued', async () => {
      const { email } = await me();
      await user.delete('/me', { password: PASSWORD }).expect(204);

      await test.api().post('/v1/auth/login').send({ email, password: PASSWORD }).expect(401);
      await test.api().post('/v1/auth/refresh').send({ refreshToken: user.refreshToken }).expect(401);
      await user.get('/me').expect(401);
      // The access token outlives the account by a few minutes. It reaches nothing, and writes nothing.
      await user.patch('/me', { timeZone: 'Europe/Madrid' }).expect(401);
      await user.post('/categories', { id: crypto.randomUUID(), name: 'Late', color: '#123456' }).expect(401);
      await user.post('/tags', { id: crypto.randomUUID(), name: 'late' }).expect(401);
      await user
        .post('/expenses', {
          id: crypto.randomUUID(),
          amountMinor: 5,
          currency: 'PEN',
          occurredOn: '2026-06-01',
        })
        .expect(401);
      expect((await user.get('/expenses').expect(200)).body).toMatchObject({ items: [] });
      expect(await rowsOf(user.id)).toMatchObject({ users: 0, expenses: 0, categories: 0, tags: 0 });
    });

    it('announces that the account is gone, so that what lives elsewhere can be cleared', async () => {
      const heard = vi.fn();
      test.app.get(EventEmitter2).on('user.deleted', heard);

      await user.delete('/me', { password: PASSWORD }).expect(204);

      expect(heard).toHaveBeenCalledWith({ userId: user.id });
    });

    it('does not delete a demo account', async () => {
      await test.database.pool.query(`UPDATE users SET is_demo = true WHERE id = $1`, [user.id]);

      const response = await user.delete('/me', { password: PASSWORD }).expect(403);

      expect(response.body).toMatchObject({ code: 'DEMO_RESTRICTED' });
      await me();
    });

    it('does not delete anyone else’s account', async () => {
      const other = await test.register();

      await user.delete('/me', { password: PASSWORD }).expect(204);

      await me(other);
    });

    it('limits how often the password can be tried', async () => {
      for (let attempt = 0; attempt < 5; attempt += 1) {
        await user.delete('/me', { password: 'not the password!' }).expect(401);
      }

      const response = await user.delete('/me', { password: PASSWORD }).expect(429);

      expect(response.body).toMatchObject({ code: 'RATE_LIMITED' });
      await me();
    });

    it('needs a signed-in user', async () => {
      await test.api().delete('/v1/me').send({ password: PASSWORD }).expect(401);
    });
  });

  describe('exporting the data', () => {
    async function exported(of: TestUser = user) {
      const response = await of.get('/me/export').buffer(true).expect(200);
      return { response, data: JSON.parse(response.text) as Record<string, unknown> };
    }

    it('is a JSON file the browser saves, which nothing keeps a copy of', async () => {
      const { response } = await exported();

      expect(response.headers['content-type']).toBe('application/json; charset=utf-8');
      expect(response.headers['content-disposition']).toBe('attachment; filename="expenses-data.json"');
      expect(response.headers['cache-control']).toBe('no-store');
    });

    it('has every kind of record the user owns', async () => {
      const category = await createCategory(user, { name: 'Pets' });
      const archived = await createCategory(user, { name: 'Old' });
      await user.post(`/categories/${archived.id}/archive`).expect(200);
      const tag = await createTag(user, { name: 'trip' });
      const expense = await createExpense(user, {
        amountMinor: 450,
        merchant: 'Vet',
        note: 'Check-up',
        categoryId: category.id,
        tagIds: [tag.id],
      });

      const { data } = await exported();

      expect(data).toMatchObject({
        version: 1,
        user: { id: user.id, defaultCurrency: 'PEN', timeZone: 'America/Lima' },
        tags: [{ id: tag.id, name: 'trip' }],
        expenses: [
          { id: expense.id, amountMinor: 450, merchant: 'Vet', categoryId: category.id, tagIds: [tag.id] },
        ],
      });
      const names = (data.categories as { name: string }[]).map(({ name }) => name);
      expect(names).toEqual(expect.arrayContaining(['Pets', 'Old', 'Groceries']));
      expect(names).toHaveLength(14);
      expect(new Date(data.exportedAt as string).getTime()).toBeGreaterThan(Date.now() - 10_000);
    });

    it('leaves out what was deleted, and secrets', async () => {
      const kept = await createExpense(user, { merchant: 'Kept' });
      const gone = await createExpense(user, { merchant: 'Gone' });
      await user.delete(`/expenses/${gone.id}`).expect(204);

      const { response, data } = await exported();

      expect((data.expenses as { id: string }[]).map(({ id }) => id)).toEqual([kept.id]);
      expect(response.text).not.toMatch(/passwordHash|password_hash|\$argon2|refreshToken/);
    });

    it('never has another user’s records', async () => {
      const other = await test.register();
      const theirs = await createExpense(other, { merchant: 'Secret' });
      const theirTag = await createTag(other, { name: 'private' });
      await createExpense(user, { merchant: 'Mine' });

      const { response, data } = await exported();

      expect(response.text).not.toContain(theirs.id);
      expect(response.text).not.toContain(theirTag.id);
      expect(response.text).not.toContain('Secret');
      expect(response.text).not.toContain(other.id);
      expect(data.expenses).toHaveLength(1);
    });

    it('has them all, however many pages that takes', async () => {
      await test.database.pool.query(
        `INSERT INTO expenses (id, user_id, amount_minor, currency, fx_rate, fx_source, amount_default_minor,
                               default_currency, occurred_on, source, field_versions, version)
         SELECT gen_random_uuid(), $1, 100 + n, 'PEN', 1, 'identity', 100 + n, 'PEN',
                DATE '2025-01-01' + n, 'manual', '{}'::jsonb, n
           FROM generate_series(1, 250) AS n`,
        [user.id],
      );

      const { response, data } = await exported();

      expect(data.expenses).toHaveLength(250);
      expect(response.headers['transfer-encoding']).toBe('chunked');
    });

    it('is an empty list of expenses for a new user', async () => {
      const { data } = await exported();

      expect(data.expenses).toEqual([]);
      expect(data.tags).toEqual([]);
    });

    it('needs a signed-in user', async () => {
      await test.api().get('/v1/me/export').expect(401);
    });
  });
});
