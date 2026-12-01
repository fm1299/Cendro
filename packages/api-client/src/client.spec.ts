import { describe, expect, it } from 'vitest';

import { createApiClient } from './client.js';
import {
  callOf,
  category,
  emptyResponse,
  expense,
  fakeFetch,
  ID,
  jsonResponse,
  me,
  OTHER_ID,
  problemResponse,
  summary,
  tag,
  tokens,
} from '../test/support.js';

function clientWith(...responses: Parameters<typeof fakeFetch>) {
  const fetch = fakeFetch(...responses);
  return { fetch, api: createApiClient({ baseUrl: 'https://api.test/v1', fetch }) };
}

describe('auth', () => {
  it('registers and signs in with the user and the tokens', async () => {
    const { api, fetch } = clientWith(
      jsonResponse({ user: me, tokens }, 201),
      jsonResponse({ user: me, tokens }),
    );
    const register = {
      email: 'ana@example.com',
      password: 'correct horse battery',
      defaultCurrency: 'EUR',
      timeZone: 'Europe/Madrid',
    };

    await expect(api.auth.register(register)).resolves.toEqual({ user: me, tokens });
    await api.auth.login({ email: register.email, password: register.password });

    expect(callOf(fetch, 0)).toMatchObject({
      url: 'https://api.test/v1/auth/register',
      method: 'POST',
      body: register,
    });
    expect(callOf(fetch, 1).url).toBe('https://api.test/v1/auth/login');
  });

  it('refreshes, signs out and asks for a demo', async () => {
    const { api, fetch } = clientWith(
      jsonResponse({ tokens }),
      emptyResponse(),
      jsonResponse({ user: me, tokens }, 201),
    );

    await expect(api.auth.refresh('old')).resolves.toEqual({ tokens });
    await api.auth.logout('old');
    await api.auth.demo();

    expect(callOf(fetch, 0).body).toEqual({ refreshToken: 'old' });
    expect(callOf(fetch, 1)).toMatchObject({
      url: 'https://api.test/v1/auth/logout',
      body: { refreshToken: 'old' },
    });
    expect(callOf(fetch, 2)).toMatchObject({ url: 'https://api.test/v1/auth/demo', method: 'POST' });
  });

  it('asks for a password reset', async () => {
    const { api, fetch } = clientWith(emptyResponse(202), emptyResponse());

    await api.auth.forgotPassword({ email: 'ana@example.com' });
    await api.auth.resetPassword({ token: 't', newPassword: 'correct horse battery' });

    expect(callOf(fetch, 0).url).toBe('https://api.test/v1/auth/password/forgot');
    expect(callOf(fetch, 1).url).toBe('https://api.test/v1/auth/password/reset');
  });
});

describe('session (the web app)', () => {
  it('reads only the user from a sign-in, and never a token', async () => {
    const { api } = clientWith(jsonResponse({ user: me }), jsonResponse({ user: me, tokens }, 201));

    await expect(api.session.login({ email: 'ana@example.com', password: 'x' })).resolves.toEqual({
      user: me,
    });
    const registered = await api.session.register({
      email: 'ana@example.com',
      password: 'correct horse battery',
      defaultCurrency: 'EUR',
      timeZone: 'Europe/Madrid',
    });

    expect(registered).toEqual({ user: me });
    expect(registered).not.toHaveProperty('tokens');
  });

  it('signs out without a token and reaches the demo and password routes', async () => {
    const { api, fetch } = clientWith(
      emptyResponse(),
      jsonResponse({ user: me }, 201),
      emptyResponse(202),
      emptyResponse(),
    );

    await api.session.logout();
    await api.session.demo();
    await api.session.forgotPassword({ email: 'ana@example.com' });
    await api.session.resetPassword({ token: 't', newPassword: 'correct horse battery' });

    expect(callOf(fetch, 0)).toMatchObject({ url: 'https://api.test/v1/auth/logout', body: undefined });
    expect(callOf(fetch, 1).url).toBe('https://api.test/v1/auth/demo');
    expect(callOf(fetch, 2).url).toBe('https://api.test/v1/auth/password/forgot');
    expect(callOf(fetch, 3).url).toBe('https://api.test/v1/auth/password/reset');
  });
});

describe('me', () => {
  it('reads and updates the account', async () => {
    const { api, fetch } = clientWith(jsonResponse(me), jsonResponse({ ...me, timeZone: 'America/Lima' }));

    await expect(api.me.get()).resolves.toEqual(me);
    await expect(api.me.update({ timeZone: 'America/Lima' })).resolves.toHaveProperty(
      'timeZone',
      'America/Lima',
    );

    expect(callOf(fetch, 1)).toMatchObject({ method: 'PATCH', body: { timeZone: 'America/Lima' } });
  });

  it('deletes the account, registers a push token and links the export', async () => {
    const { api, fetch } = clientWith(emptyResponse(), emptyResponse());

    await api.me.delete({ password: 'secret' });
    await api.me.registerPushToken({ expoToken: 'ExponentPushToken[x]', platform: 'ios' });

    expect(callOf(fetch, 0)).toMatchObject({
      method: 'DELETE',
      url: 'https://api.test/v1/me',
      body: { password: 'secret' },
    });
    expect(callOf(fetch, 1).url).toBe('https://api.test/v1/me/push-tokens');
    expect(api.me.exportUrl()).toBe('https://api.test/v1/me/export');
  });
});

describe('expenses', () => {
  it('lists a page with the filters in the query', async () => {
    const { api, fetch } = clientWith(jsonResponse({ items: [expense], nextCursor: 'abc' }));

    const page = await api.expenses.list({
      from: '2026-06-01',
      categoryId: [ID, 'none'],
      minAmount: 100,
      sort: 'amount',
      order: 'asc',
      limit: 25,
    });

    expect(page).toEqual({ items: [expense], nextCursor: 'abc' });
    expect(callOf(fetch).url).toBe(
      `https://api.test/v1/expenses?from=2026-06-01&categoryId=${ID}&categoryId=none&minAmount=100&sort=amount&order=asc&limit=25`,
    );
  });

  it('creates, reads, updates and deletes one expense by its id', async () => {
    const { api, fetch } = clientWith(
      jsonResponse(expense, 201),
      jsonResponse(expense),
      jsonResponse({ ...expense, version: 2 }),
      emptyResponse(),
    );

    await api.expenses.create({ id: ID, amountMinor: 450, currency: 'EUR', occurredOn: '2026-06-15' });
    await api.expenses.get(ID);
    const updated = await api.expenses.update(ID, { amountMinor: 500, expectedVersion: 1 });
    await api.expenses.delete(ID);

    expect(updated.version).toBe(2);
    expect(callOf(fetch, 0)).toMatchObject({ method: 'POST', url: 'https://api.test/v1/expenses' });
    expect(callOf(fetch, 1).url).toBe(`https://api.test/v1/expenses/${ID}`);
    expect(callOf(fetch, 2)).toMatchObject({
      method: 'PATCH',
      body: { amountMinor: 500, expectedVersion: 1 },
    });
    expect(callOf(fetch, 3).method).toBe('DELETE');
  });

  it('rejects an answer that is not an expense', async () => {
    const { api } = clientWith(jsonResponse({ ...expense, amountMinor: 4.5 }));

    await expect(api.expenses.get(ID)).rejects.toMatchObject({ code: 'INTERNAL' });
  });

  it('surfaces a version conflict with the current expense', async () => {
    const { api } = clientWith(problemResponse(409, 'VERSION_CONFLICT', { details: { current: expense } }));

    await expect(api.expenses.update(ID, { note: 'x', expectedVersion: 0 })).rejects.toMatchObject({
      code: 'VERSION_CONFLICT',
      details: { current: expense },
    });
  });

  it('links the CSV export with the filters', () => {
    const { api } = clientWith();

    expect(api.expenses.exportCsvUrl()).toBe('https://api.test/v1/expenses/export.csv');
    expect(api.expenses.exportCsvUrl({ from: '2026-06-01', tagId: [ID, OTHER_ID] })).toBe(
      `https://api.test/v1/expenses/export.csv?from=2026-06-01&tagId=${ID}&tagId=${OTHER_ID}`,
    );
  });

  it('escapes an id that is not a UUID', async () => {
    const { api, fetch } = clientWith(problemResponse(404, 'NOT_FOUND'));

    await expect(api.expenses.get('a/b')).rejects.toMatchObject({ status: 404 });

    expect(callOf(fetch).url).toBe('https://api.test/v1/expenses/a%2Fb');
  });
});

describe('categories', () => {
  it('lists, creates, renames, archives and unarchives', async () => {
    const { api, fetch } = clientWith(
      jsonResponse([category]),
      jsonResponse(category, 201),
      jsonResponse({ ...category, name: 'Food' }),
      jsonResponse({ ...category, archivedAt: '2026-06-15T09:30:00.000Z' }),
      jsonResponse(category),
    );

    await expect(api.categories.list({ includeArchived: true })).resolves.toEqual([category]);
    await api.categories.create({ id: ID, name: 'Groceries', color: '#2E7D32' });
    await api.categories.update(ID, { name: 'Food', expectedVersion: 1 });
    const archived = await api.categories.archive(ID);
    await api.categories.unarchive(ID);

    expect(archived.archivedAt).not.toBeNull();
    expect(callOf(fetch, 0).url).toBe('https://api.test/v1/categories?includeArchived=true');
    expect(callOf(fetch, 2).method).toBe('PATCH');
    expect(callOf(fetch, 3)).toMatchObject({
      method: 'POST',
      url: `https://api.test/v1/categories/${ID}/archive`,
    });
    expect(callOf(fetch, 4).url).toBe(`https://api.test/v1/categories/${ID}/unarchive`);
  });

  it('rejects a list that is not an array', async () => {
    const { api } = clientWith(jsonResponse(category));

    await expect(api.categories.list()).rejects.toMatchObject({ code: 'INTERNAL' });
  });
});

describe('tags', () => {
  it('lists, creates, renames and deletes', async () => {
    const { api, fetch } = clientWith(
      jsonResponse([tag]),
      jsonResponse(tag, 201),
      jsonResponse({ ...tag, name: 'office' }),
      emptyResponse(),
    );

    await expect(api.tags.list()).resolves.toEqual([tag]);
    await api.tags.create({ id: ID, name: 'work' });
    await api.tags.update(ID, { name: 'office', expectedVersion: 1 });
    await api.tags.delete(ID);

    expect(callOf(fetch, 0).url).toBe('https://api.test/v1/tags');
    expect(callOf(fetch, 3)).toMatchObject({ method: 'DELETE', url: `https://api.test/v1/tags/${ID}` });
  });
});

describe('reports', () => {
  it('reads the summary of a month', async () => {
    const { api, fetch } = clientWith(jsonResponse(summary));

    await expect(api.reports.summary('2026-06')).resolves.toEqual(summary);

    expect(callOf(fetch).url).toBe('https://api.test/v1/reports/summary?month=2026-06');
  });

  it('asks for the current month when none is given', async () => {
    const { api, fetch } = clientWith(jsonResponse(summary));

    await api.reports.summary();

    expect(callOf(fetch).url).toBe('https://api.test/v1/reports/summary');
  });

  it('rejects a summary whose shares are out of range', async () => {
    const broken = {
      ...summary,
      byCategory: [{ categoryId: null, totalMinor: 1, count: 1, pctOfTotal: 101 }],
    };
    const { api } = clientWith(jsonResponse(broken));

    await expect(api.reports.summary('2026-06')).rejects.toMatchObject({ code: 'INTERNAL' });
  });
});
