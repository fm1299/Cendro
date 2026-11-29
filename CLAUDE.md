# CLAUDE.md

Multi-client expense tracker (web, mobile, API) with AI features. The spec is [docs/requirements.md](docs/requirements.md),
the design (schemas, contracts, dependency rules) is [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), and the roadmap is
[docs/PLAN.md](docs/PLAN.md). Work one milestone at a time and tick its boxes when it's done.

## Tech stack
- **Monorepo:** pnpm workspaces + Turborepo, TypeScript strict everywhere, Node LTS. Package scope `@expenses/*`.
- **API** (`apps/api`): NestJS 11 (Express), Drizzle ORM + drizzle-kit, PostgreSQL 17, Redis + BullMQ, nestjs-zod +
  Swagger, nestjs-pino, argon2, jose, @nestjs/throttler.
- **Web** (`apps/web`): Next.js App Router, React 19, TanStack Query v5, React Hook Form + Zod, Tailwind v4 + shadcn/ui,
  Recharts, next-intl. The browser talks only to the same-origin BFF at `/api/*`.
- **Mobile** (`apps/mobile`): Expo + Expo Router, expo-sqlite + Drizzle, expo-secure-store, custom sync engine.
- **Shared** (`packages/shared`): Zod v4 contracts, money and date utilities, error codes. Its only dependency is `zod`.
- **AI:** Google Gemini (`@google/genai`) behind the `LlmProvider` port, with `FakeProvider` in tests and CI.
- **Infra:** S3 API (MinIO locally, R2 in production), Resend email (Mailpit locally), Expo push.
- **Tests:** Vitest, Supertest, Testcontainers, Playwright + axe, jest-expo + React Native Testing Library.

## Folder structure
```
apps/api/src/      main.ts worker.ts app.module.ts config/ common/{errors,validation,pagination,context,logging,throttling}/
                   infra/{db,redis,queue,storage,mail,push,sentry}/
                   modules/{auth,users,expenses,categories,tags,budgets,recurring,reports,fx,sync,files,ai,demo,admin,
                            maintenance,health}/
apps/api/          test/ (integration, security/, acceptance/)  evals/  drizzle.config.ts
apps/web/src/      app/{(auth),(app),api/[...path]}/  features/<feature>/  components/ui/  lib/  server/
apps/web/          messages/  e2e/
apps/mobile/       app/{(auth),(tabs)}/  src/{db,sync,features,lib}/  app.config.ts
packages/shared/src/      contracts/ money/ dates/ errors/ limits.ts
packages/api-client/src/  typed fetch client (web + mobile)
packages/config/          tsconfig bases, eslint flat config, vitest preset
docs/{requirements,ARCHITECTURE,PLAN}.md docs/adr/  docker-compose.yml  scripts/  .github/workflows/
```
Inside an API module: `x.module.ts`, `x.controller.ts`, `x.service.ts`, `x.repository.ts`, `domain/` (pure functions),
and `index.ts` (the public API). Unit tests sit next to the code as `*.spec.ts`. API integration tests go in
`apps/api/test/*.int-spec.ts`.

## Coding rules
**Money and time**
- Money is always an integer `amountMinor` plus an ISO 4217 `currency`. Never use floats, `parseFloat` or `toFixed`
  for money; use `@expenses/shared/money`. FX rates are decimal strings and never JS numbers.
- `occurredOn` is a local calendar date `"YYYY-MM-DD"`. All timestamps are UTC ISO-8601 strings / `timestamptz`.

**Contracts**
- Every request and response schema is defined once in `packages/shared/src/contracts` and imported everywhere.
  Never hand-write a duplicate DTO or type.
- Every endpoint validates its input with the shared schema, and errors use the codes in `packages/shared/src/errors/codes.ts`.

**Security**
- Every repository method takes `userId` as its first argument and filters by it.
- `userId` comes only from `@CurrentUser()`, never from the body, params or LLM output.
- A resource that belongs to another user returns `NOT_FOUND` (404), never 403.
- Throw `AppError(code, details?)`, never a bare `HttpException` with a free-text message.
- Never log passwords, tokens, receipt contents, prompts or model output. Logs carry ids, counts and timings.

**Module boundaries** (enforced by dependency-cruiser)
- Import another module only through its `index.ts`.
- Controllers call services; only `*.repository.ts` files import `infra/db/schema`.
- `domain/` code is pure: no Nest, Drizzle or I/O.
- Cross-module side effects go through domain events (`@nestjs/event-emitter`).

**AI**
- Every LLM call goes through `AiGateway`. `@google/genai` is imported only in `modules/ai/provider/`.
- The LLM never does arithmetic. Compute figures in SQL or code and hand them to the model.
- AI results are drafts and are never saved automatically.
- Untrusted text goes only in user content, never in system prompts.

**Data**
- Change the schema only through `db:generate` migrations, and never edit a migration that has already been applied.
- Every write to a syncable table bumps `user_sync_state.last_version` inside the same transaction.
- Expenses, categories and tags are soft-deleted (`deletedAt`). Their IDs are client-generated UUIDv7.

**Style**
- No `any` (use `unknown` and parse with Zod) and no `!` non-null assertions.
- Use named exports and kebab-case file names.
- UI text goes through i18n keys, and user-facing error text is looked up by error `code`.
- `package.json` scripts must run on Windows, so no bash-only syntax. Use Node scripts in `scripts/`.

## Commands (run from the repo root)
```
pnpm install                      # install workspace
pnpm dev:setup                    # .env from .env.example, docker compose up -d, migrate, seed
pnpm dev                          # run all apps (turbo); one app: pnpm --filter @expenses/api dev
pnpm lint | pnpm typecheck        # ESLint / tsc --noEmit across workspace
pnpm test                         # unit tests (Vitest / jest-expo)
pnpm test:int                     # API integration tests (needs Docker: Testcontainers)
pnpm test:e2e                     # Playwright web E2E (+ axe)
pnpm deps:check                   # dependency-cruiser boundary rules
pnpm build                        # build all apps and packages
pnpm --filter @expenses/api db:generate | db:migrate | db:seed
pnpm evals | pnpm evals:live      # AI eval suite with FakeProvider / real Gemini (needs GEMINI_API_KEY)
```
Before you call a task done, run `pnpm lint && pnpm typecheck && pnpm test`, plus `pnpm test:int` if you touched the API.
The scripts are created in M1 (see docs/PLAN.md). If one is missing, add it as docs/PLAN.md specifies rather than inventing another.
