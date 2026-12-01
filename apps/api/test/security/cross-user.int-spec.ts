/**
 * NFR-SEC-2: a user can't read, change or learn about another user's data. Every route the API serves has to be
 * listed below, so adding one without covering it fails the suite.
 */
import {
  type Category,
  categorySchema,
  type Expense,
  expenseSchema,
  meSchema,
  pageSchema,
  reportSummarySchema,
  type Tag,
  tagSchema,
} from '@expenses/shared';
import { asc, eq } from 'drizzle-orm';
import type request from 'supertest';
import { v7 as uuidv7 } from 'uuid';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { categories, expenses, expenseTags, tags, userSyncState } from '../../src/infra/db/schema';
import { createTestApi, type TestApi, type TestUser } from '../support/api';
import { createCategory, createExpense, createTag, createUser, expenseBody } from '../support/factories';
import { documentedRoutes, registeredRoutes } from '../support/route-inventory';

type Owner = {
  user: TestUser;
  category: Category;
  archived: Category;
  tag: Tag;
  expense: Expense;
  /** A second one with nothing filled in, so that a list of one row has a next page. */
  plain: Expense;
};

/** Words that appear only in this person's data. */
const SECRETS = { alice: 'zanzibar', bob: 'quokka' };

let test: TestApi;
let alice: Owner;
let bob: Owner;

async function createOwner(word: string): Promise<Owner> {
  const user = await createUser(test);
  const category = await createCategory(user, { name: `${word} category` });
  const archived = await createCategory(user, { name: `${word} archived` });
  await user.post(`/categories/${archived.id}/archive`).expect(200);
  const tag = await createTag(user, { name: `${word} tag` });
  const expense = await createExpense(user, {
    merchant: `${word} merchant`,
    note: `${word} note`,
    categoryId: category.id,
    tagIds: [tag.id],
  });
  const plain = await createExpense(user, { occurredOn: '2026-01-01' });
  return { user, category, archived, tag, expense, plain };
}

/** Everything stored for a user that a request could change. */
async function snapshot(userId: string) {
  const { db } = test.database;
  return {
    categories: await db
      .select()
      .from(categories)
      .where(eq(categories.userId, userId))
      .orderBy(asc(categories.id)),
    tags: await db.select().from(tags).where(eq(tags.userId, userId)).orderBy(asc(tags.id)),
    expenses: await db.select().from(expenses).where(eq(expenses.userId, userId)).orderBy(asc(expenses.id)),
    links: await db
      .select({ expenseId: expenseTags.expenseId, tagId: expenseTags.tagId })
      .from(expenseTags)
      .innerJoin(expenses, eq(expenses.id, expenseTags.expenseId))
      .where(eq(expenses.userId, userId)),
    sync: await db.select().from(userSyncState).where(eq(userSyncState.userId, userId)),
  };
}

/** Fails if a response mentions anything of Alice's: an id of hers, or a word only she used. */
async function expectNothingOfAlices(body: unknown) {
  const { categories: hers, tags: herTags, expenses: herExpenses } = await snapshot(alice.user.id);
  const text = JSON.stringify(body);
  const ids = [alice.user.id, ...[...hers, ...herTags, ...herExpenses].map((row) => row.id)];

  expect(ids.filter((id) => text.includes(id))).toEqual([]);
  expect(text).not.toContain(SECRETS.alice);
}

type IdRoute = {
  /** The id of Alice's resource the route is called on. */
  target: () => string;
  /** A request that would succeed for the owner: a bad one would be refused before ownership is checked. */
  send: (as: TestUser, id: string) => request.Test;
  ownerStatus: number;
};

const idRoutes: Record<string, IdRoute> = {
  'PATCH /v1/categories/{id}': {
    target: () => alice.category.id,
    send: (as, id) =>
      as.patch(`/categories/${id}`, { name: 'taken over', expectedVersion: alice.category.version }),
    ownerStatus: 200,
  },
  'POST /v1/categories/{id}/archive': {
    target: () => alice.category.id,
    send: (as, id) => as.post(`/categories/${id}/archive`),
    ownerStatus: 200,
  },
  'POST /v1/categories/{id}/unarchive': {
    target: () => alice.archived.id,
    send: (as, id) => as.post(`/categories/${id}/unarchive`),
    ownerStatus: 200,
  },
  'PATCH /v1/tags/{id}': {
    target: () => alice.tag.id,
    send: (as, id) => as.patch(`/tags/${id}`, { name: 'taken over', expectedVersion: alice.tag.version }),
    ownerStatus: 200,
  },
  'DELETE /v1/tags/{id}': {
    target: () => alice.tag.id,
    send: (as, id) => as.delete(`/tags/${id}`),
    ownerStatus: 204,
  },
  'GET /v1/expenses/{id}': {
    target: () => alice.expense.id,
    send: (as, id) => as.get(`/expenses/${id}`),
    ownerStatus: 200,
  },
  'PATCH /v1/expenses/{id}': {
    target: () => alice.expense.id,
    send: (as, id) =>
      as.patch(`/expenses/${id}`, { note: 'taken over', expectedVersion: alice.expense.version }),
    ownerStatus: 200,
  },
  'DELETE /v1/expenses/{id}': {
    target: () => alice.expense.id,
    send: (as, id) => as.delete(`/expenses/${id}`),
    ownerStatus: 204,
  },
};

/** Signed-in routes without a path id. Each shows that Bob gets only his own, and can't reach Alice's. */
const otherRoutes: Record<string, () => Promise<void>> = {
  'GET /v1/me': async () => {
    const response = await bob.user.get('/me').expect(200);

    expect(meSchema.parse(response.body).id).toBe(bob.user.id);
    await expectNothingOfAlices(response.body);
  },

  'PATCH /v1/me': async () => {
    const before = await snapshot(alice.user.id);
    const hers = await alice.user.get('/me').expect(200);

    const response = await bob.user
      .patch('/me', { timeZone: 'Europe/Madrid', defaultCurrency: 'EUR', budgetThresholds: [10] })
      .expect(200);

    expect(meSchema.parse(response.body).id).toBe(bob.user.id);
    await expectNothingOfAlices(response.body);
    expect((await alice.user.get('/me').expect(200)).body).toEqual(hers.body);
    expect(await snapshot(alice.user.id)).toEqual(before);
  },

  'DELETE /v1/me': async () => {
    const before = await snapshot(alice.user.id);

    await bob.user.delete('/me', { password: 'correct horse battery' }).expect(204);

    expect(await snapshot(alice.user.id)).toEqual(before);
    await alice.user.get('/me').expect(200);
    await alice.user.get(`/expenses/${alice.expense.id}`).expect(200);
  },

  'GET /v1/me/export': async () => {
    const response = await bob.user.get('/me/export').buffer(true).expect(200);

    expect(response.text).toContain(bob.expense.id);
    await expectNothingOfAlices(response.text);
  },

  'GET /v1/expenses/export.csv': async () => {
    // Filters that find Alice's expense for her, so that finding nothing for Bob means something.
    const aimedAtAlice = [
      '',
      `?categoryId=${alice.category.id}`,
      `?tagId=${alice.tag.id}`,
      `?q=${SECRETS.alice}`,
    ];
    for (const query of aimedAtAlice) {
      const response = await bob.user.get(`/expenses/export.csv${query}`).buffer(true).expect(200);

      await expectNothingOfAlices(response.text);
      // The header, and his own two expenses with no filter or none of them with one that fits only Alice's.
      const lines = response.text.split('\r\n').filter(Boolean);
      expect(lines).toHaveLength(query === '' ? 3 : 1);
    }
  },

  'GET /v1/reports/summary': async () => {
    const response = await bob.user.get('/reports/summary?month=2026-06').expect(200);

    const summary = reportSummarySchema.parse(response.body);
    // Both users spent in June, so a total of Alice's too would be twice his own.
    expect(summary.totalMinor).toBe(bob.expense.amountMinor);
    expect(summary.byCategory.map(({ categoryId }) => categoryId)).toEqual([bob.category.id]);
    await expectNothingOfAlices(response.body);
  },

  'GET /v1/categories': async () => {
    for (const query of ['', '?includeArchived=true']) {
      const response = await bob.user.get(`/categories${query}`).expect(200);
      const listed = z.array(categorySchema).parse(response.body);

      expect(listed.map((category) => category.id)).toContain(bob.category.id);
      await expectNothingOfAlices(listed);
    }
  },

  'GET /v1/tags': async () => {
    const response = await bob.user.get('/tags').expect(200);

    expect(z.array(tagSchema).parse(response.body)).toEqual([bob.tag]);
    await expectNothingOfAlices(response.body);
  },

  'GET /v1/expenses': async () => {
    const list = async (as: Owner, query: string) => {
      const response = await as.user.get(`/expenses?${query}`).expect(200);
      return pageSchema(expenseSchema).parse(response.body);
    };
    // Each filter finds Alice's expense for her, so finding nothing for Bob means something.
    const aimedAtAlice = [
      `categoryId=${alice.category.id}`,
      `tagId=${alice.tag.id}`,
      `merchant=${SECRETS.alice}`,
      `q=${SECRETS.alice}`,
    ];
    for (const query of aimedAtAlice) {
      expect((await list(alice, query)).items).toHaveLength(1);
      expect((await list(bob, query)).items).toEqual([]);
    }

    const shared = [
      '',
      'categoryId=none',
      'from=2026-01-01&to=2026-12-31',
      'minAmount=0&maxAmount=100000',
      'q=merchant',
      'sort=amount',
      'sort=createdAt&order=asc',
    ];
    for (const query of shared) {
      await expectNothingOfAlices(await list(bob, query));
    }
    expect((await list(bob, '')).items).toEqual([bob.expense, bob.plain]);

    // A cursor isn't tied to its user, so using someone else's must still page through your own rows only.
    const { nextCursor } = await list(alice, 'limit=1');
    expect(nextCursor).not.toBeNull();
    await expectNothingOfAlices(await list(bob, `limit=1&cursor=${nextCursor ?? ''}`));
  },

  'POST /v1/categories': async () => {
    const reused = await bob.user.post('/categories', {
      id: alice.category.id,
      name: 'mine now',
      color: '#000000',
    });

    expect(reused.status).toBe(409);
    expect(reused.body).toMatchObject({ code: 'ID_CONFLICT' });
    await expectNothingOfAlices({ ...(reused.body as object), requestId: '' });
    // Alice's names are free for Bob.
    await createCategory(bob.user, { name: alice.category.name });
  },

  'POST /v1/tags': async () => {
    const reused = await bob.user.post('/tags', { id: alice.tag.id, name: alice.tag.name });

    expect(reused.status).toBe(409);
    expect(reused.body).toMatchObject({ code: 'ID_CONFLICT' });
    await createTag(bob.user, { name: alice.tag.name });
  },

  'POST /v1/expenses': async () => {
    // Even sent exactly as Alice sent it, her id doesn't answer with her expense.
    const replay = await bob.user.post(
      '/expenses',
      expenseBody({ id: alice.expense.id, merchant: alice.expense.merchant, note: alice.expense.note }),
    );

    expect(replay.status).toBe(409);
    expect(replay.body).toMatchObject({ code: 'ID_CONFLICT' });
    expect(replay.body).not.toHaveProperty('details');

    for (const [field, value] of [
      ['categoryId', alice.category.id],
      ['tagIds', [alice.tag.id]],
    ] as const) {
      const created = await bob.user.post('/expenses', expenseBody({ [field]: value }));
      const updated = await bob.user.patch(`/expenses/${bob.expense.id}`, {
        [field]: value,
        expectedVersion: bob.expense.version,
      });

      expect([created.status, updated.status]).toEqual([422, 422]);
    }
    expect((await snapshot(bob.user.id)).expenses).toHaveLength(2);
  },

  'POST /v1/auth/logout': async () => {
    await bob.user.post('/auth/logout', { refreshToken: alice.user.refreshToken }).expect(204);

    await test.api().post('/v1/auth/refresh').send({ refreshToken: alice.user.refreshToken }).expect(200);
  },
};

/** Routes anyone may call. They take no id, and `auth.int-spec.ts` covers what they reveal. */
const publicRoutes = [
  'GET /v1/health',
  'GET /v1/health/ready',
  'POST /v1/auth/login',
  'POST /v1/auth/password/forgot',
  'POST /v1/auth/password/reset',
  'POST /v1/auth/refresh',
  'POST /v1/auth/register',
];

describe('cross-user access', () => {
  beforeAll(async () => {
    test = await createTestApi({ redisDatabase: 6 });
  });

  beforeEach(async () => {
    await test.reset();
    alice = await createOwner(SECRETS.alice);
    bob = await createOwner(SECRETS.bob);
  });

  afterAll(async () => {
    await test.close();
  });

  describe('the route list', () => {
    const covered = [...Object.keys(idRoutes), ...Object.keys(otherRoutes), ...publicRoutes].sort();

    it('covers every documented route, and no other', async () => {
      const documented = await documentedRoutes(test.app);

      expect(documented.map((route) => route.name).sort()).toEqual([...covered].sort());
    });

    it('is complete: no route is served without being documented', async () => {
      const documented = await documentedRoutes(test.app);

      expect(registeredRoutes(test.app)).toEqual(documented);
    });

    it('treats every route with a path id as one', async () => {
      const withId = (await documentedRoutes(test.app)).filter((route) => route.hasPathId);

      expect(withId.map((route) => route.name).sort()).toEqual(Object.keys(idRoutes).sort());
    });

    it('needs a token for every route that isn’t public', async () => {
      const guarded = (await documentedRoutes(test.app)).filter(
        (route) => !publicRoutes.includes(route.name),
      );
      const answered = [];

      for (const { name, method, path } of guarded) {
        const response = await test.api()[method](path.replaceAll(/\{\w+\}/g, uuidv7()));
        if (response.status !== 401) {
          answered.push(`${name} → ${response.status}`);
        }
      }

      expect(guarded.length).toBeGreaterThan(0);
      expect(answered).toEqual([]);
    });
  });

  describe.each(Object.entries(idRoutes))('%s', (_name, { target, send, ownerStatus }) => {
    it('answers 404 for another user’s resource and leaves it alone', async () => {
      const before = await snapshot(alice.user.id);

      const response = await send(bob.user, target());

      expect(response.status).toBe(404);
      expect(response.body).toMatchObject({ code: 'NOT_FOUND' });
      // The same answer as for an id nobody has, so it doesn't say that this one exists.
      const unknown = await send(bob.user, uuidv7());
      expect({ ...(response.body as object), requestId: '' }).toEqual({
        ...(unknown.body as object),
        requestId: '',
      });
      expect(await snapshot(alice.user.id)).toEqual(before);
    });

    it('works for the owner, so the refusal was about who asked', async () => {
      await send(alice.user, target()).expect(ownerStatus);
    });
  });

  describe.each(Object.entries(otherRoutes))('%s', (_name, check) => {
    it('gives Bob nothing of Alice’s and changes nothing of hers', async () => {
      const before = await snapshot(alice.user.id);

      await check();

      expect(await snapshot(alice.user.id)).toEqual(before);
    });
  });
});
