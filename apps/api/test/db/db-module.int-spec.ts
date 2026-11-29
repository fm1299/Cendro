import { setTimeout as sleep } from 'node:timers/promises';

import { Logger } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { sql } from 'drizzle-orm';
import { pino } from 'pino';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { pinoHttpOptions } from '../../src/common/logging/logger.module';
import { ENV } from '../../src/config/config.module';
import { envSchema, parseEnv } from '../../src/config/env.schema';
import type { Database } from '../../src/infra/db/client';
import { DB, DbModule } from '../../src/infra/db/db.module';
import { users } from '../../src/infra/db/schema';
import { createTestDatabase, insertUser, type TestDatabase } from '../support/test-db';

describe('DbModule', () => {
  let database: TestDatabase;
  let module: TestingModule;
  let db: Database;

  beforeAll(async () => {
    database = await createTestDatabase();
    module = await Test.createTestingModule({ imports: [DbModule] })
      .overrideProvider(ENV)
      .useValue(parseEnv({ DATABASE_URL: database.url }, envSchema))
      .compile();
    db = module.get<Database>(DB);
  });

  afterAll(async () => {
    await module.close();
    await database.close();
  });

  const query = async () => (await db.execute<{ one: number }>(sql`SELECT 1 AS one`)).rows;

  it('provides a database that uses the configured URL', async () => {
    const id = await insertUser(database.db);

    expect(await db.select({ id: users.id }).from(users)).toEqual([{ id }]);
  });

  it('survives the server dropping an idle connection, and logs it', async () => {
    const logged = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    await query();

    await database.pool.query(
      `SELECT pg_terminate_backend(pid) FROM pg_stat_activity
       WHERE datname = current_database() AND pid <> pg_backend_pid()`,
    );
    await sleep(200);

    expect(logged).toHaveBeenCalledWith(expect.anything(), 'Idle database connection failed');
    expect(await query()).toEqual([{ one: 1 }]);
  });

  it.each([
    ['a constraint violation', () => insertTwice('SECRET@example.com')],
    ['a value of the wrong type', () => db.execute(sql`SELECT ${'SECRET'}::uuid`)],
  ])('logs %s without the values of the query', async (_name, run) => {
    const error: unknown = await run().then(
      () => null,
      (reason: unknown) => reason,
    );
    let line = '';
    const { serializers } = pinoHttpOptions('info');
    const logger = pino(
      { serializers: { err: pino.stdSerializers.wrapErrorSerializer(serializers?.err as never) } },
      { write: (text: string) => void (line += text) },
    );

    logger.error({ err: error }, 'Unhandled error');

    // The raw error does hold the value, which is what makes this worth checking.
    expect(String(error)).toContain('SECRET');
    expect(line).toContain('Failed query: ');
    expect(line).not.toContain('SECRET');
  });

  async function insertTwice(email: string) {
    await insertUser(db, email);
    await insertUser(db, email);
  }
});
