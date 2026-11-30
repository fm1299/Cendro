import { type Category, categorySchema, problemDetailsSchema } from '@expenses/shared';
import { eq } from 'drizzle-orm';
import { v7 as uuidv7 } from 'uuid';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { categories, userSyncState } from '../src/infra/db/schema';
import { DEFAULT_CATEGORIES } from '../src/infra/db/seed/default-categories';
import { CategoriesService } from '../src/modules/categories';
import { createTestApi, type TestApi, type TestUser } from './support/api';

describe('categories', () => {
  let test: TestApi;
  let user: TestUser;

  beforeAll(async () => {
    test = await createTestApi({ redisDatabase: 2 });
  });

  beforeEach(async () => {
    await test.reset();
    user = await test.register();
  });

  afterAll(async () => {
    await test.close();
  });

  async function list(of: TestUser = user, query = ''): Promise<Category[]> {
    const response = await of.get(`/categories${query}`).expect(200);
    return z.array(categorySchema).parse(response.body);
  }

  const pets = () => ({ id: uuidv7(), name: 'Pets', color: '#AA5500', icon: 'paw-print' });

  async function create(body: object = pets(), by: TestUser = user): Promise<Category> {
    const response = await by.post('/categories', body).expect(201);
    return categorySchema.parse(response.body);
  }

  const lastVersion = async (of: TestUser = user) => {
    const [state] = await test.database.db
      .select({ lastVersion: userSyncState.lastVersion })
      .from(userSyncState)
      .where(eq(userSyncState.userId, of.id));
    return state?.lastVersion;
  };

  const named = async (name: string) => {
    const found = (await list()).find((category) => category.name === name);
    if (!found) {
      throw new Error(`No category called ${name}`);
    }
    return found;
  };

  describe('for a new user', () => {
    it('are the default ones, each with its own version', async () => {
      const copied = await list();

      expect(copied.map((category) => category.defaultKey).sort()).toEqual(
        DEFAULT_CATEGORIES.map((category) => category.key).sort(),
      );
      const versions = copied.map((category) => category.version).sort((a, b) => a - b);
      expect(versions).toEqual(DEFAULT_CATEGORIES.map((_, index) => index + 1));
      expect(await lastVersion()).toBe(DEFAULT_CATEGORIES.length);
      expect(await named('Groceries')).toMatchObject({
        color: '#16A34A',
        icon: 'shopping-basket',
        archivedAt: null,
        deletedAt: null,
      });
    });

    it('are their own copies', async () => {
      const other = await test.register();
      const mine = new Set((await list()).map((category) => category.id));

      const theirs = await list(other);

      expect(theirs).toHaveLength(DEFAULT_CATEGORIES.length);
      expect(theirs.filter((category) => mine.has(category.id))).toEqual([]);
    });

    it('are not copied twice, even when the copy runs again', async () => {
      const service = test.app.get(CategoriesService);
      await user.post(`/categories/${(await named('Travel')).id}/archive`).expect(200);
      const version = await lastVersion();

      await Promise.all([service.copyDefaults(user.id), service.copyDefaults(user.id)]);

      expect(await list(user, '?includeArchived=true')).toHaveLength(DEFAULT_CATEGORIES.length);
      expect(await lastVersion()).toBe(version);
    });

    it('does not fail registration when copying them does', async () => {
      const service = test.app.get(CategoriesService);
      vi.spyOn(service, 'copyDefaults').mockRejectedValueOnce(new Error('database gone'));

      const stranded = await test.register();

      expect(await list(stranded)).toEqual([]);
    });
  });

  it('are listed by name', async () => {
    await create({ id: uuidv7(), name: 'apples', color: '#000000' });

    const names = (await list()).map((category) => category.name);

    expect(names.slice(0, 2)).toEqual(['apples', 'Dining out']);
  });

  describe('create', () => {
    it('stores the category with the next version', async () => {
      const body = pets();

      const category = await create({ ...body, name: '  Pets  ' });

      expect(category).toMatchObject({ ...body, defaultKey: null, archivedAt: null });
      expect(category.version).toBe(DEFAULT_CATEGORIES.length + 1);
      expect(await list()).toContainEqual(category);
    });

    it('answers a repeat of the same request with 200, writing nothing', async () => {
      const body = pets();
      const first = await create(body);

      const replay = await user.post('/categories', body);

      expect(replay.status).toBe(200);
      expect(replay.body).toEqual(first);
      expect(await lastVersion()).toBe(first.version);
    });

    it('lets only one of two simultaneous copies of a request create it', async () => {
      const body = pets();

      const responses = await Promise.all([1, 2, 3].map(() => user.post('/categories', body)));

      expect(responses.map((response) => response.status).sort()).toEqual([200, 200, 201]);
    });

    it.each([{ name: 'Cats' }, { color: '#000000' }, { icon: null }])(
      'refuses the same id with %j changed',
      async (change) => {
        const body = pets();
        await create(body);

        const response = await user.post('/categories', { ...body, ...change });

        expect(response.status).toBe(409);
        expect(response.body).toMatchObject({ code: 'ID_CONFLICT' });
      },
    );

    it('refuses another user’s id without touching their category', async () => {
      const other = await test.register();
      const body = pets();
      await create(body, other);

      const response = await user.post('/categories', { ...body, name: 'Mine now' });

      expect(response.status).toBe(409);
      expect(response.body).toMatchObject({ code: 'ID_CONFLICT' });
      expect((await list(other)).find((category) => category.id === body.id)?.name).toBe('Pets');
    });

    it.each(['Groceries', 'GROCERIES', ' groceries '])(
      'refuses the name %j, which is taken',
      async (name) => {
        const version = await lastVersion();

        const response = await user.post('/categories', { ...pets(), name });

        expect(response.status).toBe(409);
        expect(response.body).toMatchObject({ code: 'NAME_TAKEN' });
        expect(await lastVersion()).toBe(version);
      },
    );

    it('allows a name another user has', async () => {
      await create(pets(), await test.register());

      await create(pets());
    });

    it('validates the body', async () => {
      const response = await user.post('/categories', { id: 'nope', name: '', color: 'red' });

      expect(response.status).toBe(422);
      expect(problemDetailsSchema.parse(response.body).errors?.map((error) => error.path)).toEqual([
        'id',
        'name',
        'color',
      ]);
    });
  });

  describe('rename', () => {
    it('changes only what is sent and bumps the version', async () => {
      const category = await create();

      const response = await user
        .patch(`/categories/${category.id}`, { name: 'Animals', expectedVersion: category.version })
        .expect(200);

      const renamed = categorySchema.parse(response.body);
      expect(renamed).toMatchObject({ name: 'Animals', color: '#AA5500', icon: 'paw-print' });
      expect(renamed.version).toBe(category.version + 1);
      expect(renamed.updatedAt >= category.updatedAt).toBe(true);
    });

    it('can clear the icon, and change the case of the name', async () => {
      const category = await create();

      const response = await user
        .patch(`/categories/${category.id}`, {
          name: 'PETS',
          icon: null,
          expectedVersion: category.version,
        })
        .expect(200);

      expect(response.body).toMatchObject({ name: 'PETS', icon: null });
    });

    it('writes nothing when nothing changes', async () => {
      const category = await create();

      const response = await user
        .patch(`/categories/${category.id}`, { name: 'Pets', expectedVersion: category.version })
        .expect(200);

      expect(response.body).toEqual(category);
      expect(await lastVersion()).toBe(category.version);
    });

    it('refuses a stale version and returns the current category', async () => {
      const category = await create();
      const patch = (name: string) =>
        user.patch(`/categories/${category.id}`, { name, expectedVersion: category.version });
      const current = (await patch('Animals').expect(200)).body as Category;

      const response = await patch('Beasts');

      expect(response.status).toBe(409);
      expect(response.body).toMatchObject({ code: 'VERSION_CONFLICT', details: { current } });
    });

    it('refuses a name that is taken', async () => {
      const category = await create();

      const response = await user.patch(`/categories/${category.id}`, {
        name: 'travel',
        expectedVersion: category.version,
      });

      expect(response.status).toBe(409);
      expect(response.body).toMatchObject({ code: 'NAME_TAKEN' });
      expect(await named('Pets')).toEqual(category);
    });
  });

  describe('archive and unarchive', () => {
    const archive = (id: string) => user.post(`/categories/${id}/archive`);
    const unarchive = (id: string) => user.post(`/categories/${id}/unarchive`);

    it('hides the category from the list until it is restored', async () => {
      const category = await create();

      const archived = categorySchema.parse((await archive(category.id).expect(200)).body);

      expect(archived.archivedAt).not.toBeNull();
      expect(archived.version).toBe(category.version + 1);
      expect(await list()).not.toContainEqual(archived);
      expect(await list(user, '?includeArchived=false')).not.toContainEqual(archived);
      expect(await list(user, '?includeArchived=true')).toContainEqual(archived);

      const restored = categorySchema.parse((await unarchive(category.id).expect(200)).body);

      expect(restored).toMatchObject({ archivedAt: null, version: category.version + 2 });
      expect(await list()).toContainEqual(restored);
    });

    it('can be repeated without writing', async () => {
      const category = await create();
      const first = (await archive(category.id).expect(200)).body as Category;

      const again = await archive(category.id).expect(200);

      expect(again.body).toEqual(first);
      expect(await lastVersion()).toBe(first.version);
    });

    it('frees the name, so that restoring can find it taken', async () => {
      const category = await create();
      await archive(category.id).expect(200);
      await create(pets());

      const response = await unarchive(category.id);

      expect(response.status).toBe(409);
      expect(response.body).toMatchObject({ code: 'NAME_TAKEN' });
    });
  });

  describe('someone else’s, deleted or unknown', () => {
    const calls = [
      ['PATCH', (by: TestUser, id: string) => by.patch(`/categories/${id}`, { expectedVersion: 1 })],
      ['archive', (by: TestUser, id: string) => by.post(`/categories/${id}/archive`)],
      ['unarchive', (by: TestUser, id: string) => by.post(`/categories/${id}/unarchive`)],
    ] as const;

    it.each(calls)('answers %s with 404', async (_name, call) => {
      const other = await test.register();
      const theirs = await create(pets(), other);
      const deleted = await create();
      await test.database.db
        .update(categories)
        .set({ deletedAt: new Date() })
        .where(eq(categories.id, deleted.id));

      for (const id of [theirs.id, deleted.id, uuidv7(), 'not-an-id']) {
        const response = await call(user, id);

        expect(response.status).toBe(404);
        expect(response.body).toMatchObject({ code: 'NOT_FOUND' });
      }
      expect(await list(other)).toContainEqual(theirs);
    });

    it('is left out of the list', async () => {
      const other = await test.register();
      const theirs = await create(pets(), other);

      const mine = await list(user, '?includeArchived=true');

      expect(mine.map((category) => category.id)).not.toContain(theirs.id);
    });
  });

  it('needs an access token', async () => {
    await test.api().get('/v1/categories').expect(401);
  });
});
