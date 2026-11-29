# ADR-0002: Drizzle ORM on both the API and mobile

- **Status:** Accepted
- **Date:** 2026-11-28
- **Related:** requirements.md §7 (proposed stack: "Prisma or Drizzle"), FR-REP-4, FR-SYNC-1, NFR-MAINT-4, NFR-PERF-1; ADR-0004

## Context
The SRS leaves the ORM open (Prisma or Drizzle). The data layer has to support:
- server-side aggregations for reports, budgets and insights in SQL (FR-REP-4, FR-AI-19)
- Postgres-specific features: generated `tsvector` columns, `pg_trgm` indexes, partial indexes, `numeric`,
  `NULLS NOT DISTINCT` and row locks for version allocation (ADR-0005)
- versioned migrations (NFR-MAINT-4)
- p95 reads under 300 ms with 10k expenses per user (NFR-PERF-1)

The mobile app also needs a typed local SQLite database for offline-first storage (ADR-0004). Using one data
tool on both sides means one set of skills and one way of writing schemas.

## Decision
We will use **Drizzle ORM with drizzle-kit**:
- **API:** `drizzle-orm/node-postgres` with schemas in `apps/api/src/infra/db/schema/*.ts`. Migrations are
  generated as SQL into `apps/api/src/infra/db/migrations/` and committed. SQL that drizzle-kit can't express
  (extensions, generated columns, views) is added by hand to the generated migration file.
- **Mobile:** `drizzle-orm/expo-sqlite` with schemas in `apps/mobile/src/db/schema.ts`, migrations bundled with
  the app, and `useLiveQuery` for reactive lists.
- **Casing:** `casing: 'snake_case'`, so SQL columns are snake_case and TypeScript properties are camelCase.
- **Complex aggregates** are written with Drizzle's `sql` template in repositories, keeping them parameterized.
- **Migration discipline:** a migration that has been applied is never edited. Fixes go in a new migration.

## Alternatives considered
| Option | Why not chosen |
|---|---|
| Prisma | Excellent DX, but reports and sync queries would need `$queryRaw` (losing types), generated columns and partial indexes need workarounds, and its React Native/Expo SQLite support is less mature, so we'd have two different data tools. |
| Kysely | A good type-safe query builder, but schema and migration tooling are DIY and there's no Expo SQLite story as integrated as Drizzle's. |
| TypeORM / MikroORM | Decorator-heavy entity models hide the SQL and are a poor fit for SQL-first aggregates. |

## Consequences
**Positive**
- SQL stays visible and reviewable, and aggregates are typed end to end.
- The same schema and migration concepts apply on server and mobile.
- Thin runtime with no query engine binary, so container images are small and cold starts fast.

**Negative / trade-offs**
- Less abstraction: developers must know SQL (intended here).
- drizzle-kit can't generate some objects (extensions, generated `tsvector`, views), so those are hand-edited
  into migrations and reviewed carefully.
- Mobile tests need a Node SQLite driver (`better-sqlite3`) because `expo-sqlite` doesn't run under Jest.

**Follow-ups**
- PLAN.md 1.6: `drizzle.config.ts`, the initial migration with extensions, and Testcontainers test DB support.
- PLAN.md 5.2: mobile schema, bundled migrations and the `better-sqlite3` test driver.
