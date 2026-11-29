// Entry point of `db:seed`. Safe to run again.
import { loadDatabaseUrl } from '../../../config/load-env';
import { createDatabase, createPool } from '../client';
import { seedDefaultCategories } from './default-categories';

async function seed(): Promise<void> {
  const pool = createPool(loadDatabaseUrl());
  try {
    await seedDefaultCategories(createDatabase(pool));
  } finally {
    await pool.end();
  }
}

seed().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
