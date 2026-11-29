// Entry point of `db:migrate`. After a build it also runs as `node dist/infra/db/migrate.js`.
import { loadDatabaseUrl } from '../../config/load-env';
import { runMigrations } from './migrator';

runMigrations(loadDatabaseUrl()).catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
