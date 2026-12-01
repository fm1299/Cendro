import { setTimeout as sleep } from 'node:timers/promises';

import { v7 as uuidv7 } from 'uuid';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { tags } from '../../src/infra/db/schema';
import { bumpVersion } from '../../src/infra/db/sync-version';
import { createTestDatabase, insertUser, type TestDatabase } from '../support/test-db';

describe('bumpVersion', () => {
  let database: TestDatabase;
  let userId: string;

  beforeAll(async () => {
    database = await createTestDatabase();
  });

  beforeEach(async () => {
    await database.reset();
    userId = await insertUser(database.db);
  });

  afterAll(async () => {
    await database.close();
  });

  const bump = (id = userId) => database.db.transaction((tx) => bumpVersion(tx, id));

  const oneTo = (count: number) => Array.from({ length: count }, (_, index) => index + 1);

  it('gives 50 concurrent writes the versions 1 to 50, with no gap or repeat', async () => {
    const write = (index: number) =>
      database.db.transaction(async (tx) => {
        const version = await bumpVersion(tx, userId);
        await tx.insert(tags).values({ id: uuidv7(), userId, name: `tag ${index}`, version });
        return version;
      });

    const versions = await Promise.all(oneTo(50).map(write));
    const stored = await database.db.select({ version: tags.version }).from(tags).orderBy(tags.version);

    expect(versions.toSorted((a, b) => a - b)).toEqual(oneTo(50));
    expect(stored.map((row) => row.version)).toEqual(oneTo(50));
  });

  it('counts each user separately', async () => {
    const other = await insertUser(database.db);

    expect([await bump(), await bump(), await bump(other)]).toEqual([1, 2, 1]);
  });

  it('returns the version of a rolled-back write', async () => {
    const aborted = database.db.transaction(async (tx) => {
      await bumpVersion(tx, userId);
      throw new Error('abort');
    });

    await expect(aborted).rejects.toThrow('abort');
    expect(await bump()).toBe(1);
  });

  it('makes a later write wait until the earlier one commits', async () => {
    let commit: () => void = () => undefined;
    const held = new Promise<void>((resolve) => (commit = resolve));
    let allocated: () => void = () => undefined;
    const locked = new Promise<void>((resolve) => (allocated = resolve));

    const first = database.db.transaction(async (tx) => {
      const version = await bumpVersion(tx, userId);
      allocated();
      await held;
      return version;
    });
    await locked;

    let secondFinished = false;
    const second = bump().then((version) => {
      secondFinished = true;
      return version;
    });
    await sleep(200);
    expect(secondFinished).toBe(false);

    commit();
    expect([await first, await second]).toEqual([1, 2]);
  });

  it('fails for a user without sync state', async () => {
    await expect(bump(uuidv7())).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
  });
});
