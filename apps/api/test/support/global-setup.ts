import { PostgreSqlContainer } from '@testcontainers/postgresql';
import type { TestProject } from 'vitest/node';

import { runMigrations } from '../../src/infra/db/migrator';
import { createDatabaseOnServer, databaseUrl, TEMPLATE_DATABASE } from './server';

declare module 'vitest' {
  // Augmenting a module takes an interface.
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions
  export interface ProvidedContext {
    postgresUrl: string;
  }
}

/**
 * Starts one PostgreSQL for the whole run, the same major version as `docker-compose.yml`, and migrates a
 * template that `createTestDatabase` copies.
 */
export async function setup(project: TestProject) {
  const container = await new PostgreSqlContainer('postgres:17').start();
  const serverUrl = container.getConnectionUri();

  await createDatabaseOnServer(serverUrl, TEMPLATE_DATABASE, 'template1');
  await runMigrations(databaseUrl(serverUrl, TEMPLATE_DATABASE));
  project.provide('postgresUrl', serverUrl);

  return async () => {
    await container.stop();
  };
}
