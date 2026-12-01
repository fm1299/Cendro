import { PostgreSqlContainer } from '@testcontainers/postgresql';
import { GenericContainer, Wait } from 'testcontainers';
import type { TestProject } from 'vitest/node';

import { runMigrations } from '../../src/infra/db/migrator';
import { createDatabaseOnServer, databaseUrl, TEMPLATE_DATABASE } from './server';

declare module 'vitest' {
  // Augmenting a module takes an interface.
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions
  export interface ProvidedContext {
    postgresUrl: string;
    /** Without a database number. Each test file that writes to Redis appends its own. */
    redisUrl: string;
    /** The SMTP server that catches the emails the API sends. */
    smtpHost: string;
    smtpPort: number;
    /** Mailpit's HTTP API, where the tests read what arrived. */
    mailpitUrl: string;
  }
}

/**
 * Starts one PostgreSQL, one Redis and one Mailpit for the whole run, the same major versions as `docker-compose.yml`, and
 * migrates a template that `createTestDatabase` copies.
 */
export async function setup(project: TestProject) {
  const [container, redis, mail] = await Promise.all([
    new PostgreSqlContainer('postgres:17').start(),
    new GenericContainer('redis:7')
      .withExposedPorts(6379)
      .withWaitStrategy(Wait.forLogMessage('Ready to accept connections'))
      .start(),
    new GenericContainer('axllent/mailpit:v1.34')
      .withExposedPorts(1025, 8025)
      .withWaitStrategy(Wait.forHttp('/livez', 8025))
      .start(),
  ]);
  const serverUrl = container.getConnectionUri();

  await createDatabaseOnServer(serverUrl, TEMPLATE_DATABASE, 'template1');
  await runMigrations(databaseUrl(serverUrl, TEMPLATE_DATABASE));
  project.provide('postgresUrl', serverUrl);
  project.provide('redisUrl', `redis://${redis.getHost()}:${redis.getMappedPort(6379)}`);
  project.provide('smtpHost', mail.getHost());
  project.provide('smtpPort', mail.getMappedPort(1025));
  project.provide('mailpitUrl', `http://${mail.getHost()}:${mail.getMappedPort(8025)}`);

  return async () => {
    await Promise.all([container.stop(), redis.stop(), mail.stop()]);
  };
}
