import { defineConfig } from 'drizzle-kit';

// Only `db:generate` uses this, which needs no database. `db:migrate` runs `src/infra/db/migrate.ts`.
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/infra/db/schema/index.ts',
  out: './src/infra/db/migrations',
  casing: 'snake_case',
});
