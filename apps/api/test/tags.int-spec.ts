import { type Tag, tagSchema } from '@expenses/shared';
import { eq } from 'drizzle-orm';
import { v7 as uuidv7 } from 'uuid';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { tags, userSyncState } from '../src/infra/db/schema';
import { createTestApi, type TestApi, type TestUser } from './support/api';

describe('tags', () => {
  let test: TestApi;
  let user: TestUser;

  beforeAll(async () => {
    test = await createTestApi({ redisDatabase: 3 });
  });

  beforeEach(async () => {
    await test.reset();
    user = await test.register();
  });

  afterAll(async () => {
    await test.close();
  });

  async function list(of: TestUser = user): Promise<Tag[]> {
    const response = await of.get('/tags').expect(200);
    return z.array(tagSchema).parse(response.body);
  }

  async function create(name = 'Holiday', by: TestUser = user, id = uuidv7()): Promise<Tag> {
    const response = await by.post('/tags', { id, name }).expect(201);
    return tagSchema.parse(response.body);
  }

  const lastVersion = async () => {
    const [state] = await test.database.db
      .select({ lastVersion: userSyncState.lastVersion })
      .from(userSyncState)
      .where(eq(userSyncState.userId, user.id));
    return state?.lastVersion;
  };

  it('creates, lists by name, renames and soft-deletes, bumping the version each time', async () => {
    const start = (await lastVersion()) ?? 0;
    const work = await create('work');
    const holiday = await create('Holiday');

    expect([work.version, holiday.version]).toEqual([start + 1, start + 2]);
    expect(await list()).toEqual([holiday, work]);

    const response = await user
      .patch(`/tags/${work.id}`, { name: 'Office', expectedVersion: work.version })
      .expect(200);
    const renamed = tagSchema.parse(response.body);

    expect(renamed).toMatchObject({ id: work.id, name: 'Office', version: start + 3 });

    await user.delete(`/tags/${work.id}`).expect(204);

    expect(await list()).toEqual([holiday]);
    const [row] = await test.database.db.select().from(tags).where(eq(tags.id, work.id));
    expect(row?.deletedAt).not.toBeNull();
    expect(row?.version).toBe(start + 4);
    expect(await lastVersion()).toBe(start + 4);
  });

  it('deletes once, however often it is asked', async () => {
    const tag = await create();
    await user.delete(`/tags/${tag.id}`).expect(204);
    const version = await lastVersion();

    await user.delete(`/tags/${tag.id}`).expect(204);

    expect(await lastVersion()).toBe(version);
  });

  it('answers a repeated create with 200, and a different one with ID_CONFLICT', async () => {
    const tag = await create();

    const replay = await user.post('/tags', { id: tag.id, name: ' Holiday ' });
    const different = await user.post('/tags', { id: tag.id, name: 'Work' });

    expect(replay.status).toBe(200);
    expect(replay.body).toEqual(tag);
    expect(different.status).toBe(409);
    expect(different.body).toMatchObject({ code: 'ID_CONFLICT' });
    expect(await lastVersion()).toBe(tag.version);
  });

  it('does not bring a deleted tag back by repeating its create', async () => {
    const tag = await create();
    await user.delete(`/tags/${tag.id}`).expect(204);

    const response = await user.post('/tags', { id: tag.id, name: tag.name });

    expect(response.status).toBe(409);
    expect(response.body).toMatchObject({ code: 'ID_CONFLICT' });
    expect(await list()).toEqual([]);
  });

  it('refuses a name that is taken, in any case, until its tag is deleted', async () => {
    const tag = await create();

    const response = await user.post('/tags', { id: uuidv7(), name: 'HOLIDAY' });

    expect(response.status).toBe(409);
    expect(response.body).toMatchObject({ code: 'NAME_TAKEN' });

    await user.delete(`/tags/${tag.id}`).expect(204);
    await create('HOLIDAY');
  });

  it('refuses renaming to a taken name or from a stale version', async () => {
    const holiday = await create('Holiday');
    const work = await create('Work');
    const rename = (name: string, expectedVersion: number) =>
      user.patch(`/tags/${work.id}`, { name, expectedVersion });

    const taken = await rename('holiday', work.version);
    const stale = await rename('Office', holiday.version);

    expect(taken.status).toBe(409);
    expect(taken.body).toMatchObject({ code: 'NAME_TAKEN' });
    expect(stale.status).toBe(409);
    expect(stale.body).toMatchObject({ code: 'VERSION_CONFLICT', details: { current: work } });
    expect(await list()).toEqual([holiday, work]);
  });

  it('hides another user’s tags and refuses their ids', async () => {
    const other = await test.register();
    const theirs = await create('Holiday', other);

    const patch = await user.patch(`/tags/${theirs.id}`, { name: 'x', expectedVersion: theirs.version });
    const remove = await user.delete(`/tags/${theirs.id}`);
    const reuse = await user.post('/tags', { id: theirs.id, name: 'Mine' });

    expect([patch.status, remove.status, reuse.status]).toEqual([404, 404, 409]);
    expect(await list()).toEqual([]);
    expect(await list(other)).toEqual([theirs]);
    // The same name is free for a different user.
    await create('Holiday');
  });

  it.each([uuidv7(), 'not-an-id'])('answers the unknown id %s with 404', async (id) => {
    await user.delete(`/tags/${id}`).expect(404);
    await user.patch(`/tags/${id}`, { expectedVersion: 1 }).expect(404);
  });

  it('needs an access token', async () => {
    await test.api().get('/v1/tags').expect(401);
  });
});
