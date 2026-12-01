# Implementation Plan

This is a phased checklist. Each milestone is a small vertical slice that can be **tested on its own** and
merged as one PR. Paths are relative to the repo root. The design reference is [ARCHITECTURE.md](ARCHITECTURE.md)
and the conventions are in [CLAUDE.md](../CLAUDE.md).

**How to use it:**
- Finish milestones in order. Within a phase, a milestone depends only on earlier ones.
- A milestone is done when its **Verify** step passes and `pnpm lint && pnpm typecheck && pnpm test` is green.
- Tick the boxes as you go.
- SRS milestones map to phases: M1 Foundation → Phase 1, M2 Web → Phase 2, M3 Mobile → Phase 3, M4 AI core →
  Phase 4, M5 Offline sync → Phase 5, M6 Insights → Phase 6, M7 Polish → Phase 7.

---

## Phase 0: Decisions on record
### 0.1 Architecture decision records
- [x] `docs/adr/0000-template.md`
- [x] `docs/adr/0001-modular-monolith.md`
- [x] `docs/adr/0002-drizzle-orm.md`
- [x] `docs/adr/0003-gemini-behind-provider-port.md`
- [x] `docs/adr/0004-expo-sqlite-custom-sync.md`
- [x] `docs/adr/0005-per-user-sync-version.md`
- [x] `docs/adr/0006-bff-cookie-proxy.md`
- [x] `docs/adr/0007-fx-snapshot-per-expense.md`
- [x] `docs/adr/0008-ephemeral-demo-sandbox.md`
- [x] `docs/adr/0009-problem-details-errors.md`
- [x] `docs/adr/0010-per-user-default-categories.md`

**Verify:** each ADR states its context, decision and consequences. Reviewed manually.

---

## Phase 1: Foundation (API, shared, infra, CI)

### 1.1 Monorepo skeleton
- [x] `package.json` with the root scripts `dev`, `build`, `lint`, `typecheck`, `test`, `test:int`, `test:e2e`,
      `deps:check`, `dev:setup`, `evals`, `evals:live`, plus `"packageManager": "pnpm@…"`
- [x] `pnpm-workspace.yaml` (`apps/*`, `packages/*`)
- [x] `turbo.json`
- [x] `.npmrc`, `.nvmrc`, `.gitignore`, `.gitattributes` (`* text=auto eol=lf`), `.editorconfig`,
      `.prettierrc.json`, `.prettierignore`
- [x] `packages/config/package.json`
- [x] `packages/config/tsconfig/base.json`, `node.json`, `react.json`
- [x] `packages/config/eslint/base.js`, `react.js`, `nest.js`
- [x] `packages/config/vitest/preset.ts`
- [x] `eslint.config.js` (root)

**Verify:** after `git init && pnpm install`, `pnpm lint` and `pnpm typecheck` succeed on the empty workspace.

### 1.2 Shared: money and dates
- [x] `packages/shared/package.json` (`@expenses/shared`, exports `.`, `./money`, `./dates`, `./contracts`,
      `./errors`) and `packages/shared/tsconfig.json`, `packages/shared/vitest.config.ts`
- [x] `packages/shared/src/money/currencies.ts` (ISO 4217 code → minor-unit exponent)
- [x] `packages/shared/src/money/money.ts` (parse a user's decimal string into minor units, format with `Intl`, add, compare)
- [x] `packages/shared/src/money/convert.ts` (BigInt fixed-point FX conversion, half-even rounding)
- [x] `packages/shared/src/money/*.spec.ts`
- [x] `packages/shared/src/dates/local-date.ts` (today in a time zone, month boundaries, week start, add periods)
- [x] `packages/shared/src/dates/local-date.spec.ts`
- [x] `packages/shared/src/index.ts`

**Verify:** `pnpm --filter @expenses/shared test` reaches at least 90% coverage. Cases include JPY (exponent 0),
KWD (exponent 3), `"4.50"` → 450, rounding ties, and DST boundaries.

### 1.3 Shared: errors and base contracts
- [x] `packages/shared/src/errors/codes.ts` (a code → HTTP status map, as const)
- [x] `packages/shared/src/errors/problem.ts` (the `ProblemDetails` Zod schema)
- [x] `packages/shared/src/limits.ts` (every cap from ARCHITECTURE §5.5)
- [x] `packages/shared/src/contracts/common.ts` (Uuid, LocalDate, YearMonth, Timestamp, Money, Page, cursor query)
- [x] `packages/shared/src/contracts/auth.ts` and `me.ts`
- [x] `packages/shared/src/contracts/category.ts` and `tag.ts`
- [x] `packages/shared/src/contracts/expense.ts` (Expense, CreateExpense, UpdateExpense, ExpenseListQuery)
- [x] `packages/shared/src/contracts/*.spec.ts`

**Verify:** the schema tests pass. Valid fixtures parse, and invalid ones fail with the expected paths:
negative amount, bad currency, more than 10 tags, a float `amountMinor`.

### 1.4 Local infrastructure
- [x] `docker-compose.yml`: postgres:17, redis:7, minio + `minio-init` (creates the `receipts` bucket), mailpit, all with healthchecks
- [x] `.env.example`
- [x] `scripts/dev-setup.mjs` (copies the env file, runs `docker compose up -d --wait`, migrates, seeds)

**Verify:** `pnpm dev:setup` leaves every container healthy, and running it a second time is a no-op.

### 1.5 API bootstrap, errors and health
- [x] `apps/api/package.json`, `apps/api/tsconfig.json`, `apps/api/tsconfig.build.json`, `apps/api/.swcrc`,
      `apps/api/vitest.config.mts`, `apps/api/vitest.int.config.mts`
- [x] `apps/api/src/main.ts` (helmet, `/v1` prefix, body limit, Swagger at `/v1/docs`)
- [x] `apps/api/src/app.module.ts`
- [x] `apps/api/src/config/env.schema.ts` and `config.module.ts`
- [x] `apps/api/src/common/logging/logger.module.ts` (pino with redaction)
- [x] `apps/api/src/common/context/request-context.ts` (AsyncLocalStorage) and `request-id.middleware.ts`
- [x] `apps/api/src/common/errors/app-error.ts` and `problem-details.filter.ts`, with `problem-details.filter.spec.ts`
- [x] `apps/api/src/common/validation/zod-validation.pipe.ts`
- [x] `apps/api/src/modules/health/health.module.ts` and `health.controller.ts`
- [x] `apps/api/src/openapi.ts`

**Verify:**
- `pnpm --filter @expenses/api dev` serves `GET /v1/health` with 200.
- An unknown route returns a problem+json 404 that includes `requestId`.
- The filter unit tests cover `AppError`, `ZodError`, an unknown error (generic detail, no stack in the
  response) and malformed JSON.

### 1.6 Database layer and migrations
- [x] `apps/api/drizzle.config.ts`
- [x] `apps/api/src/infra/db/client.ts` and `db.module.ts` (pg Pool, Drizzle with `casing: 'snake_case'`)
- [x] `apps/api/src/infra/db/schema/users.ts`, `auth.ts`, `sync.ts`, `categories.ts`, `tags.ts`, `expenses.ts`, `index.ts`
- [x] `apps/api/src/infra/db/sync-version.ts` (`bumpVersion(tx, userId)`)
- [x] `apps/api/src/infra/db/migrations/0000_init.sql`, generated (including the `search_tsv`
      column), plus a hand-added `CREATE EXTENSION citext, pg_trgm`
- [x] `apps/api/src/infra/db/seed/default-categories.ts` and `seed.ts`
- [x] `apps/api/test/support/test-db.ts` (a Testcontainers Postgres, migrated once per run, with each test
      wrapped in a transaction or truncated)
- [x] `apps/api/test/db/migrations.int-spec.ts` and `sync-version.int-spec.ts`

**Verify:** `pnpm test:int` shows migrations applying to an empty database and the extensions present. 50
concurrent `bumpVersion` calls for one user produce versions 1–50 with no gaps or duplicates.

### 1.7 Auth and users
- [x] `apps/api/src/modules/users/users.module.ts`, `users.repository.ts`, `users.service.ts`, `me.controller.ts`, `index.ts`
- [x] `apps/api/src/modules/auth/auth.module.ts`, `auth.controller.ts`, `auth.service.ts`
- [x] `apps/api/src/modules/auth/password.service.ts` (Argon2id) and `token.service.ts` (jose access JWT,
      refresh generation and hashing)
- [x] `apps/api/src/modules/auth/refresh-token.repository.ts`
- [x] `apps/api/src/modules/auth/jwt-auth.guard.ts` (global, with a `@Public()` opt-out) and `roles.guard.ts`
- [x] `apps/api/src/common/context/current-user.decorator.ts` and `public.decorator.ts`
- [x] `apps/api/src/infra/redis/redis.module.ts`
- [x] `apps/api/src/common/throttling/throttler.config.ts` (Redis storage)
- [x] `apps/api/src/modules/auth/auth.service.spec.ts`
- [x] `apps/api/test/auth.int-spec.ts`

**Verify:** the integration tests cover:
- register → login → `GET /me`
- a wrong password and an unknown email returning identical 401 responses
- refresh rotation
- a reused refresh token after the grace window revoking the family
- two concurrent refreshes within the grace window both succeeding
- logout
- the sixth login attempt in a minute getting 429 with `Retry-After`
- the `users` row and `user_sync_state` row created on register

### 1.8 Categories and tags
- [x] `apps/api/src/modules/categories/categories.module.ts`, `categories.controller.ts`, `categories.service.ts`,
      `categories.repository.ts`, `index.ts`
- [x] `apps/api/src/modules/categories/listeners/copy-defaults.listener.ts` (on `user.registered`)
- [x] `apps/api/src/modules/tags/tags.module.ts`, `tags.controller.ts`, `tags.service.ts`, `tags.repository.ts`, `index.ts`
- [x] `packages/shared/src/events.ts` (domain event names and payload types)
- [x] `apps/api/test/categories.int-spec.ts` and `tags.int-spec.ts`

**Verify:** the integration tests show:
- a new user has the default categories
- create, rename, archive and unarchive work
- duplicate names return 409 NAME_TAKEN, case-insensitively
- an idempotent create replay returns 200
- each write bumps `version`
- tag CRUD works, including soft delete

### 1.9 Expenses CRUD, filters and pagination
- [x] `apps/api/src/modules/expenses/expenses.module.ts`, `expenses.controller.ts`, `expenses.service.ts`,
      `expenses.repository.ts`, `index.ts`
- [x] `apps/api/src/modules/expenses/domain/merchant-normalize.ts` and `merchant-normalize.spec.ts`
- [x] `apps/api/src/modules/expenses/domain/field-versions.ts` and `field-versions.spec.ts`
- [x] `apps/api/src/common/pagination/cursor.ts` and `cursor.spec.ts`
- [x] `apps/api/src/modules/fx/fx.module.ts`, `fx.service.ts`, `index.ts` (identity only for now: a non-default
      currency gets `FX_RATE_UNAVAILABLE` unless `fxRate` is supplied)
- [x] `apps/api/test/expenses.int-spec.ts`

**Verify:** the integration tests cover:
- create, read, update and delete
- replaying the same id and payload → 200; the same id with a different payload → 409 ID_CONFLICT
- PATCH with a stale `expectedVersion` → 409 with `details.current`
- soft delete hiding the row from the list
- every filter, and `q` full-text search, including partial words
- keyset pagination that stays stable while rows are inserted between pages
- a cursor reused with different filters → 422
- `tagIds` round-trip, without deleted tags
- a seeded user with 10k expenses getting list p95 under 300 ms (NFR-PERF-1, a local benchmark script
  `apps/api/test/perf/list-expenses.bench.ts`, run with `pnpm --filter @expenses/api bench`)

### 1.10 Cross-user security suite
- [x] `apps/api/test/support/factories.ts` (users, categories, tags, expenses)
- [x] `apps/api/test/support/route-inventory.ts` (reads the OpenAPI document and lists every route with a path id)
- [x] `apps/api/test/security/cross-user.int-spec.ts`

**Verify:** for every route with an `:id`, user B gets 404 on user A's resource, and the list endpoints never
return A's rows. A temporary deliberate scoping bug in `expenses.repository.ts` makes the suite fail. The test
also fails when a new id route isn't covered.

### 1.11 Boundaries, Docker image and CI
- [x] `.dependency-cruiser.cjs` (every rule in ARCHITECTURE §2), and `eslint.boundaries.js` for the two it can't see
- [x] `apps/api/Dockerfile` (multi-stage) and `.dockerignore`
- [x] `docker-compose.yml`: add `api` and a one-shot `migrate` service under the `full` profile (`worker` moved to 4.1,
      which creates its entrypoint)
- [x] `/v1/health/ready` (moved here from 7.4, since the check below needs it)
- [x] `.github/workflows/ci.yml`: install with cache → lint → typecheck → deps:check → test (coverage) →
      test:int (Docker) → build, a second job that builds the image, starts it with compose against an empty database
      and checks readiness, and a third for `pnpm audit --prod` and OSV-Scanner
- [x] `.github/dependabot.yml`
- [x] `.github/pull_request_template.md`
- [x] Open a pull request and see CI pass on GitHub (#1: all three jobs passed. After the merge Dependabot opened
      its first pull requests, so it works with the pnpm 12 lockfile; the NestJS major updates are grouped, since
      they fail one by one)

**Verify:** CI passes on a PR. A test branch that imports `expenses.repository.ts` from `categories` fails
`deps:check`. `docker compose --profile full up` serves `/v1/health/ready` with 200.

---

## Phase 2: Web client

### 2.1 Typed API client
- [x] `packages/api-client/package.json`, `tsconfig.json`
- [x] `packages/api-client/src/client.ts` (`createApiClient({ baseUrl, getHeaders, onUnauthorized })`)
- [x] `packages/api-client/src/api-error.ts` (parse with `clientProblemDetailsSchema`, never the strict one, so a
      code added after a client was released becomes the generic `INTERNAL`; do the same wherever a response
      embeds a problem, such as sync results)
- [x] `packages/api-client/src/endpoints/auth.ts`, `me.ts`, `expenses.ts`, `categories.ts`, `tags.ts`
- [x] `packages/api-client/src/*.spec.ts`

**Verify:** the unit tests, using a mocked `fetch`, show request serialization, response parsing against the
shared schemas, and problem+json becoming an `ApiError` with its `code`. A code the client doesn't know
becomes `INTERNAL`.

### 2.2 Next.js shell, theme and i18n
- [x] `apps/web/package.json`, `next.config.ts`, `tsconfig.json`, `postcss.config.mjs`, `components.json`
- [x] `apps/web/src/app/layout.tsx`, `globals.css`, `providers.tsx` (TanStack Query, next-themes, next-intl)
- [x] `apps/web/src/i18n/request.ts`, `apps/web/messages/en.json` (including an `errors.<CODE>` key for each error code)
- [x] `apps/web/src/components/ui/*` (shadcn: button, input, select, dialog, table, toast, form, dropdown-menu).
      `select` is the browser's own `<select>`: Radix's hides the rest of the page while open, which axe reports as
      `aria-hidden-focus`. The dropdown menu is not modal for the same reason
- [x] `apps/web/src/components/theme-toggle.tsx`
- [x] `apps/web/src/lib/error-message.ts` (code → i18n key) and `error-message.spec.ts`
- [x] `apps/web/playwright.config.ts` and `apps/web/e2e/smoke.spec.ts`

**Verify:** `pnpm --filter @expenses/web build` succeeds. The Playwright smoke test loads `/`, toggles the dark
theme, and finds no axe violations.

### 2.3 BFF proxy and authentication pages
- [x] `apps/web/src/server/session.ts` (cookie read/write, `server-only`)
- [x] `apps/web/src/server/csrf.ts` and `csrf.spec.ts`
- [x] `apps/web/src/server/api-proxy.ts` (forward with Bearer, refresh-once on TOKEN_EXPIRED) and `api-proxy.spec.ts`
- [x] `apps/web/src/app/api/[...path]/route.ts`
- [x] `apps/web/src/app/api/auth/login/route.ts`, `register/route.ts`, `logout/route.ts`, `demo/route.ts`
- [x] Give the API the browser's address for its rate limits (the open item in ARCHITECTURE §6): the BFF signs it
      with `BFF_SECRET`, and `apps/api/src/common/throttling/bff-client-address.ts` checks it
- [x] `apps/web/src/proxy.ts` (redirects unauthenticated users away from `(app)` routes, and sets the CSP with a
      nonce; Next.js 16 renamed `middleware.ts` to `proxy.ts`)
- [x] `apps/web/src/app/(auth)/layout.tsx`, `login/page.tsx`, `register/page.tsx`
- [x] `apps/web/src/features/auth/login-form.tsx` and `register-form.tsx`
- [x] `apps/web/src/lib/api.ts` (api-client configured for `/api`)
- [x] `apps/web/e2e/auth.spec.ts`

**Verify:**
- Unit tests: the proxy refreshes once and retries; it rejects a missing `Origin` or `X-Requested-With`; tokens
  never appear in a response body.
- E2E: register → dashboard → logout → login. Cookies are httpOnly and `document.cookie` has no tokens.

### 2.4 App layout and expense list
- [x] `apps/web/src/app/(app)/layout.tsx` (sidebar navigation, user menu)
- [x] `apps/web/src/app/(app)/expenses/page.tsx`
- [x] `apps/web/src/features/expenses/use-expenses.ts` (infinite query)
- [x] `apps/web/src/features/expenses/expense-table.tsx`
- [x] `apps/web/src/features/expenses/expense-filters.tsx` (filters synced with URL search params)
- [x] `apps/web/src/components/money.tsx` (formatting via shared money)
- [x] `apps/web/e2e/expenses-list.spec.ts`

**Verify:** E2E with a seeded user: filtering by date, category and amount narrows the rows, "load more" pages
through the results, and the filters survive a reload.

### 2.5 Expense create, edit and delete
- [x] `apps/web/src/features/expenses/expense-form.tsx` (React Hook Form + the shared `CreateExpense` schema;
      the id is generated with `uuidv7`)
- [x] `apps/web/src/components/money-input.tsx` and `money-input.spec.tsx`
- [x] `apps/web/src/app/(app)/expenses/new/page.tsx` and `[id]/page.tsx`
- [x] `apps/web/src/features/expenses/delete-expense-dialog.tsx`
- [x] `apps/web/e2e/expense-crud.spec.ts`

**Verify:**
- Unit: typing `"12.3"` in EUR gives 1230, and JPY rejects decimals.
- E2E: create, edit and delete an expense. A double-click on submit creates only one expense (the idempotent id).
  A VERSION_CONFLICT shows the localized message.

### 2.6 Categories and tags management
- [x] `apps/web/src/app/(app)/categories/page.tsx`
- [x] `apps/web/src/features/categories/category-list.tsx`, `category-form.tsx` (color picker)
- [x] `apps/web/src/features/tags/tag-manager.tsx`
- [x] `apps/web/e2e/categories.spec.ts`

**Verify:** E2E: create, rename and archive a category. An archived category is hidden from the expense form
but still shows on existing expenses.

### 2.7 Monthly summary (API and dashboard)
- [x] `packages/shared/src/contracts/report.ts`
- [x] `apps/api/src/modules/reports/reports.module.ts`, `reports.controller.ts`, `reports.service.ts`,
      `reports.repository.ts` (SQL)
- [x] `apps/api/test/reports.int-spec.ts`
- [x] `apps/web/src/app/(app)/dashboard/page.tsx`
- [x] `apps/web/src/features/reports/summary-cards.tsx` and `category-breakdown.tsx` (Recharts donut + accessible table)
- [x] `packages/api-client/src/endpoints/reports.ts`

**Verify:**
- Integration: the summary totals equal a hand-written SQL `SUM` on fixtures. Deleted rows are excluded and
  uncategorized rows are grouped.
- E2E: the dashboard shows the correct total for the seeded month.

### 2.8 CSV export
- [x] `apps/api/src/modules/expenses/csv/csv-export.ts` (streaming, formula-injection escaping) and `csv-export.spec.ts`
- [x] Add the `GET /v1/expenses/export.csv` handler to `apps/api/src/modules/expenses/expenses.controller.ts`
- [x] `apps/web/src/features/expenses/export-button.tsx`
- [x] `apps/api/test/expenses-export.int-spec.ts`

**Verify:**
- Unit: `=SUM(A1)` is exported as `'=SUM(A1)`, and quotes and newlines are escaped.
- Integration: the export respects filters and streams 10k rows with constant memory.

### 2.9 Settings, data export and account deletion
- [x] `PATCH /me` in `apps/api/src/modules/users/me.controller.ts`. `DELETE /me` is in `apps/api/src/modules/auth/account.controller.ts`,
      since it checks the password and the users module can't import auth. `GET /me/export` is in the reports module
      (`data-export.controller.ts`, `data-export.service.ts`, `domain/data-export.ts`), which may read every kind of
      record, and not in users, which can't import the modules that own them
- [x] `apps/api/test/me.int-spec.ts`
- [x] `apps/web/src/app/(app)/settings/page.tsx`
- [x] `apps/web/src/features/settings/profile-form.tsx` (currency, time zone, thresholds) and `danger-zone.tsx`

**Verify:**
- Integration: after `DELETE /me` with the correct password, every user-owned table has 0 rows for that user; a
  wrong password returns 401. The export contains every entity type.
- E2E: change the time zone, delete the account, and get redirected to login.

### 2.10 Password reset by email
- [x] `apps/api/src/infra/mail/mailer.port.ts`, `resend.mailer.ts`, `smtp.mailer.ts` (Mailpit), `mail.module.ts`
- [x] `apps/api/src/modules/auth/password-reset.service.ts`, `password-reset.repository.ts`
- [x] `apps/api/test/password-reset.int-spec.ts`
- [x] `apps/web/src/app/(auth)/forgot-password/page.tsx` and `reset-password/page.tsx`

**Verify:** integration (reading the email from Mailpit's API): a request sends the email, the token resets the
password, a used or expired token is rejected, every session is revoked, and an unknown email still returns 202.

### 2.11 Web accessibility gate
- [x] `apps/web/e2e/a11y.spec.ts` (`@axe-core/playwright` on login, dashboard, the expense list, the expense
      form and settings, in light and dark themes)

**Verify:** zero serious or critical axe violations, and every core flow works with the keyboard alone
(WCAG 2.2 AA, NFR-USA-2).

---

## Phase 3: Mobile client (online first)

### 3.1 Expo scaffold
- [ ] `apps/mobile/package.json`, `app.config.ts`, `tsconfig.json`, `metro.config.js` (monorepo watchFolders),
      `babel.config.js`, `jest.config.js` (jest-expo), `eas.json`
- [ ] `apps/mobile/app/_layout.tsx`, `apps/mobile/app/(auth)/_layout.tsx`, `apps/mobile/app/(tabs)/_layout.tsx`
- [ ] `apps/mobile/src/lib/i18n.ts`, `apps/mobile/src/locales/en.json`
- [ ] `apps/mobile/src/lib/theme.ts` (light and dark)
- [ ] `apps/mobile/app/__tests__/layout.test.tsx`

**Verify:** `pnpm --filter @expenses/mobile start` opens in Expo Go or a dev client, and the jest smoke test passes.

### 3.2 Secure authentication
- [ ] `apps/mobile/src/lib/auth/token-store.ts` (expo-secure-store)
- [ ] `apps/mobile/src/lib/api.ts` (api-client plus single-flight refresh) and `api.test.ts`
- [ ] `apps/mobile/src/features/auth/auth-context.tsx`
- [ ] `apps/mobile/app/(auth)/login.tsx` and `register.tsx`

**Verify:** a unit test fires 5 concurrent requests that all get 401 and sees exactly 1 refresh call. Manual:
logging in survives an app restart, and logout clears SecureStore.

### 3.3 Quick-add and list (online)
- [ ] `apps/mobile/app/(tabs)/quick-add.tsx`
- [ ] `apps/mobile/src/features/expenses/quick-add-form.tsx` (amount keypad → category chips → save) and `quick-add-form.test.tsx`
- [ ] `apps/mobile/app/(tabs)/expenses.tsx` and `apps/mobile/app/expense/[id].tsx`
- [ ] `apps/mobile/src/features/expenses/expense-list.tsx`

**Verify:** an RNTL test adds an expense in at most 3 interactions (NFR-USA-1) and checks the API payload.
Manual: the new expense shows on the web.

### 3.4 Receipt upload (files module and camera)
- [ ] `apps/api/src/infra/storage/object-storage.port.ts`, `s3.storage.ts`, `storage.module.ts`
- [ ] `apps/api/src/infra/db/schema/receipts.ts` and a migration
- [ ] `apps/api/src/modules/files/files.module.ts`, `receipts.controller.ts`, `receipts.service.ts`,
      `receipts.repository.ts`, `index.ts`
- [ ] `packages/shared/src/contracts/receipt.ts`
- [ ] `apps/api/test/receipts.int-spec.ts` (against MinIO)
- [ ] `apps/mobile/app/(tabs)/scan.tsx`
- [ ] `apps/mobile/src/features/receipts/capture.tsx`, `compress.ts` (expo-image-manipulator), `upload.ts`
- [ ] `apps/web/src/features/receipts/receipt-uploader.tsx` (attach on the expense form)

**Verify:**
- Integration: presign → PUT → complete flips the status to `uploaded`. A size mismatch, an oversize file or an
  unsupported type is rejected. The signed GET expires. Another user's receipt returns 404. The new routes join
  the cross-user suite.
- Manual: a photo from the camera is attached to an expense.

---

## Phase 4: AI core

### 4.1 Queue infrastructure and worker
- [ ] `apps/api/src/infra/queue/queue.module.ts`, `queues.ts` (names and default job options), `dead-letter.ts`
- [ ] `apps/api/src/worker.ts`
- [ ] `docker-compose.yml`: add the `worker` service under the `full` profile
- [ ] `apps/api/test/queue.int-spec.ts`

**Verify:** a test job that always throws retries with backoff, then lands in `dead-letter`. With
`RUN_WORKERS=true`, the processors run in the HTTP process.

### 4.2 Provider port, Fake and Gemini adapters
- [ ] `apps/api/src/modules/ai/provider/llm-provider.port.ts`
- [ ] `apps/api/src/modules/ai/provider/fake.provider.ts` (fixture-scripted) and `fake.provider.spec.ts`
- [ ] `apps/api/src/modules/ai/provider/gemini.provider.ts` and `gemini.provider.spec.ts` (SDK mocked)
- [ ] `apps/api/src/modules/ai/provider/provider.module.ts` (selected by `AI_PROVIDER`)

**Verify:** the unit tests show the Zod schema becoming `responseSchema`, usage and latency being mapped, a
timeout becoming `AI_UNAVAILABLE`, and the Fake adapter returning scripted outputs in order.

### 4.3 AI gateway guardrails, consent and usage logs
- [ ] `apps/api/src/infra/db/schema/ai.ts` (`ai_request_logs`) and a migration
- [ ] `apps/api/src/modules/ai/gateway/ai-gateway.ts`, `quota.service.ts`, `input-limits.ts`, `ai-cache.ts`,
      `usage-logger.ts`, `cost.ts`
- [ ] `apps/api/src/modules/ai/gateway/*.spec.ts`
- [ ] `apps/api/src/modules/ai/ai.module.ts`, `index.ts`
- [ ] Update `PATCH /me` to require `aiConsent` before allowing `aiEnabled`

**Verify:** unit and integration tests with the Fake provider show:
- AI disabled → 403
- quota exhausted → 429
- oversized input → 413
- a cache hit skips the provider and logs `cache_hit`
- invalid output is retried once, then returns 502
- the log row has tokens and cost but no content (asserted by a snapshot of the stored row)

### 4.4 Receipt scanning
- [ ] `apps/api/src/modules/ai/prompts/receipt.prompt.ts`
- [ ] `apps/api/src/modules/ai/receipts/receipt-parse.processor.ts` and `receipt-parse.service.ts`
- [ ] Wire `POST /receipts/:id/complete` to queue the parse, and `GET /receipts/:id` to return `parsedResult`
- [ ] `apps/api/test/receipt-parse.int-spec.ts`
- [ ] `apps/web/src/features/receipts/use-receipt-parse.ts` (polling) → pre-fills `expense-form.tsx` and
      highlights uncertain fields
- [ ] `apps/mobile/src/features/receipts/review-parsed.tsx`

**Verify:**
- Integration with the Fake provider: a valid result is stored as `parsed`; invalid-then-valid output succeeds;
  two invalid outputs leave the receipt `failed`; no expense is created automatically; the same sha256 is served
  from the cache.
- Manual (acceptance #3): a photo becomes a pre-filled form, and confirming it saves the expense.

### 4.5 Smart categorization
- [ ] `apps/api/src/infra/db/schema/ai.ts`: add `merchant_category_rules` and `category_suggestion_events`, with a migration
- [ ] `apps/api/src/modules/ai/categorize/categorize.service.ts`, `merchant-rules.repository.ts`,
      `suggestion-events.repository.ts`, `categorize.controller.ts`
- [ ] `apps/api/src/modules/ai/prompts/categorize.prompt.ts`
- [ ] `apps/api/src/modules/ai/categorize/categorize.service.spec.ts`
- [ ] `apps/api/test/categorize.int-spec.ts`
- [ ] `apps/web/src/features/expenses/category-suggestion.tsx` and the equivalent in `apps/mobile/src/features/expenses/`

**Verify:**
- A known merchant returns `source: rule` and the Fake provider records 0 calls.
- A trigram match returns `merchant`.
- An unknown merchant calls the LLM with at most 20 examples.
- Accepting or correcting a suggestion records the event and learns a rule.
- The SQL accuracy query `docs/queries/categorization-accuracy.sql` returns the expected rate on fixtures.

### 4.6 Evaluation suite
- [ ] `apps/api/evals/receipts/*.jpg` (at least 15 varied receipts, synthetic or your own, with personal data redacted)
- [ ] `apps/api/evals/expected/*.json`
- [ ] `apps/api/evals/categorize-cases.json`
- [ ] `apps/api/evals/run-evals.ts` and `score.ts` (field-level accuracy, with exact total match in minor units)
- [ ] `apps/api/evals/fake-fixtures/*.json`
- [ ] `.github/workflows/evals.yml` (`workflow_dispatch`, live Gemini, uploads `evals-report.md`)

**Verify:** `pnpm evals` passes in CI on the Fake provider. `pnpm evals:live` produces a report with
per-field accuracy, latency p90 (target under 15s, NFR-PERF-3) and total cost.

### 4.7 AI disclosure, toggle and graceful degradation
- [ ] `apps/web/src/features/ai/ai-consent-dialog.tsx` (names Gemini and the free-tier data-use terms) and `ai-toggle.tsx`
- [ ] `apps/mobile/src/features/ai/ai-consent-sheet.tsx`
- [ ] `apps/web/e2e/ai-toggle.spec.ts`

**Verify:** E2E: with AI disabled, the AI controls are hidden and the API returns 403. With the Fake provider
forced to error, the expense form still saves and shows the AI_UNAVAILABLE message (NFR-REL-4).

---

## Phase 5: Offline sync

### 5.1 Server sync endpoints
- [ ] `apps/api/src/infra/db/schema/sync.ts`: add `sync_operations` and `purged_through_version`, with a migration
- [ ] `packages/shared/src/contracts/sync.ts`
- [ ] `apps/api/src/modules/sync/domain/merge-policy.ts` and `merge-policy.spec.ts` (table-driven)
- [ ] `apps/api/src/modules/sync/sync.module.ts`, `sync.controller.ts`, `push.service.ts`, `pull.service.ts`,
      `sync-operations.repository.ts`
- [ ] `apps/api/test/sync.int-spec.ts`

**Verify:**
- Unit: the merge-policy table covers no conflict, a disjoint-field merge, a same-field conflict
  (`overwritten`), edit-after-delete (`deleted`), delete-after-edit, and a category name collision (suffix).
- Integration: a duplicate `opId` returns `duplicate`; pull paginates in version order; a cursor below the purge
  horizon returns 410; another user's id returns `rejected` with ID_CONFLICT.

### 5.2 Mobile local database
- [ ] `apps/mobile/src/db/schema.ts`, `client.ts`, `drizzle.config.ts`, `migrations/*` (drizzle-kit, expo driver)
- [ ] `apps/mobile/src/db/test-db.ts` (better-sqlite3 driver for jest)

**Verify:** jest tests open the database, apply migrations and round-trip an expense with integer money.

### 5.3 Local-first writes and outbox
- [ ] `apps/mobile/src/sync/outbox.ts`
- [ ] `apps/mobile/src/features/expenses/expenses.repository.ts`, `apps/mobile/src/features/categories/categories.repository.ts`,
      `apps/mobile/src/features/tags/tags.repository.ts` (each write and its outbox op in one transaction)
- [ ] Switch `quick-add-form.tsx` and `expense-list.tsx` to the local repositories (`useLiveQuery`)
- [ ] `apps/mobile/src/sync/outbox.test.ts` and `apps/mobile/src/features/expenses/expenses.repository.test.ts`

**Verify:**
- Tests: create, edit and delete produce the right outbox ops with `changedFields`. Two edits before a push
  coalesce correctly.
- A local save takes under 100 ms (timed test, NFR-PERF-2).
- Manual: in airplane mode, adding an expense works.

### 5.4 Sync engine
- [ ] `apps/mobile/src/sync/engine.ts` (push then pull, single-flight), `push.ts`, `pull.ts`, `apply-remote.ts`, `backoff.ts`
- [ ] `apps/mobile/src/sync/triggers.ts` (NetInfo, AppState, `expo-background-task`, debounce)
- [ ] `apps/mobile/src/sync/full-resync.ts` (handles 410)
- [ ] `apps/mobile/src/sync/*.test.ts` (against a fake server implementing the contract)

**Verify:** tests show:
- each result type updating local state correctly
- a pending local field surviving a pull
- 410 triggering a full resync that keeps pending rows
- backoff growing exponentially and resetting on success

### 5.5 Sync status UI
- [ ] `apps/mobile/src/features/sync/sync-status-store.ts`, `sync-badge.tsx`, `row-sync-indicator.tsx`, `retry-button.tsx`

**Verify:** an RNTL test shows pending, failed and synced states, and retry calls the engine (FR-SYNC-6).

### 5.6 Offline-to-web acceptance
- [ ] `apps/api/test/acceptance/offline-sync.int-spec.ts` (simulates two devices, replays a push with network
      drops and duplicate ops, then checks the web list endpoint)
- [ ] `docs/acceptance/offline-to-web.md` (the manual device script)

**Verify:** the automated test shows no duplicates and correct final values. The manual run of acceptance #2
passes on a real device.

---

## Phase 6: Budgets, insights and the remaining AI features

### 6.1 Budgets and progress
- [ ] `apps/api/src/infra/db/schema/budgets.ts` and a migration
- [ ] `packages/shared/src/contracts/budget.ts`
- [ ] `apps/api/src/modules/budgets/budgets.module.ts`, `budgets.controller.ts`, `budgets.service.ts`,
      `budgets.repository.ts`, `domain/budget-status.ts` with `budget-status.spec.ts`, `index.ts`
- [ ] `apps/api/test/budgets.int-spec.ts`
- [ ] `apps/web/src/app/(app)/budgets/page.tsx`, `apps/web/src/features/budgets/budget-list.tsx`, `budget-form.tsx`
- [ ] `apps/mobile/src/features/budgets/budget-summary.tsx` (online read)

**Verify:** budgets roll forward month to month, an overall budget plus per-category budgets compute correctly,
the near and over thresholds use the user's settings, and E2E shows the progress bars.

### 6.2 Budget alerts and push notifications
- [ ] `apps/api/src/infra/db/schema/budgets.ts`: add `budget_alerts_sent`; `apps/api/src/infra/db/schema/users.ts`:
      add `push_tokens`; migrations
- [ ] `apps/api/src/infra/push/push.port.ts`, `expo.push.ts`, `push.module.ts`
- [ ] `apps/api/src/modules/budgets/listeners/threshold-check.listener.ts` and `apps/api/src/modules/budgets/alerts.processor.ts`
- [ ] `apps/mobile/src/lib/notifications.ts` (register the token → `POST /me/push-tokens`)
- [ ] `apps/api/test/budget-alerts.int-spec.ts`

**Verify:** crossing 80% sends one push, a further expense still above 80% sends nothing, crossing 100% sends
one push, and a new month resets the alerts.

### 6.3 Trends and period comparison
- [ ] `apps/api/src/modules/reports/reports.repository.ts`: add trends (zero-filled `generate_series`) and compare
- [ ] `apps/api/test/reports-trends.int-spec.ts`
- [ ] `apps/web/src/app/(app)/reports/page.tsx`, `apps/web/src/features/reports/trend-chart.tsx`, `period-compare.tsx`

**Verify:** integration shows empty weeks zero-filled, the previous period having the same length, and
`deltaPct` null when the previous total is 0. E2E renders the charts with accessible data tables.

### 6.4 Recurring expenses
- [ ] `apps/api/src/infra/db/schema/recurring.ts` and a migration
- [ ] `packages/shared/src/contracts/recurring.ts`
- [ ] `apps/api/src/modules/recurring/domain/next-occurrence.ts` and `next-occurrence.spec.ts`
- [ ] `apps/api/src/modules/recurring/recurring.module.ts`, `recurring.controller.ts`, `recurring.service.ts`,
      `recurring.repository.ts`, `recurring.processor.ts`
- [ ] `apps/api/test/recurring.int-spec.ts`
- [ ] `apps/web/src/app/(app)/recurring/page.tsx`, `apps/web/src/features/recurring/recurring-form.tsx`

**Verify:**
- Unit: January 31 monthly → Feb 28/29, Mar 31; yearly on Feb 29; every-2-weeks intervals; end dates.
- Integration: running the processor twice creates no duplicates (deterministic ids). After 3 missed months it
  catches up. Generated expenses show up in sync pull.

### 6.5 Multi-currency FX
- [ ] `apps/api/src/infra/db/schema/fx.ts` and a migration
- [ ] `apps/api/src/modules/fx/frankfurter.client.ts`, `fx-rates.repository.ts`, `fx-rates.processor.ts`,
      `fx-recompute.processor.ts`; extend `fx.service.ts`
- [ ] `apps/api/test/fx.int-spec.ts`
- [ ] `apps/web/src/features/expenses/currency-select.tsx` (shows the converted amount preview)

**Verify:** a USD expense for a EUR user converts with the rate on or before its date, a manual rate overrides
the table, a missing rate returns 422, and changing the default currency recomputes the converted amounts and
bumps versions.

### 6.6 Natural-language entry
- [ ] `apps/api/src/modules/ai/prompts/nl-entry.prompt.ts`
- [ ] `apps/api/src/modules/ai/nl-entry/parse-text.service.ts`, `parse-text.controller.ts`, `parse-text.service.spec.ts`
- [ ] `apps/web/src/features/ai/quick-text-entry.tsx` and `apps/mobile/src/features/ai/quick-text-entry.tsx`
- [ ] (C) `apps/mobile/src/features/ai/voice-input.tsx`

**Verify:** unit tests with the Fake provider show "coffee 4.50 yesterday" resolved against the user's time zone
near midnight UTC, a future date beyond +1 day rejected, the currency defaulting, and the draft never persisted.

### 6.7 Conversational assistant
- [ ] `apps/api/src/modules/ai/assistant/tools/tool-registry.ts`, `get-expenses.tool.ts`, `get-summary.tool.ts`,
      `compare-months.tool.ts`, `get-budget-status.tool.ts`, `get-top-merchants.tool.ts`
- [ ] `apps/api/src/modules/ai/assistant/numeric-guard.ts` and `numeric-guard.spec.ts`
- [ ] `apps/api/src/modules/ai/assistant/assistant.service.ts` and `assistant.controller.ts` (SSE)
- [ ] `apps/api/src/modules/ai/prompts/assistant.prompt.ts`
- [ ] `apps/api/test/security/ai-tools-cross-user.int-spec.ts`
- [ ] `apps/api/test/acceptance/assistant-figures.int-spec.ts` (5 representative questions with scripted Fake
      tool calls, comparing figures to direct SQL)
- [ ] `apps/web/src/app/(app)/assistant/page.tsx`, `apps/web/src/features/ai/chat-panel.tsx`, `use-chat-stream.ts`

**Verify:**
- The tools ignore any `userId` the model supplies.
- An injected "ignore instructions" note in an expense doesn't change tool permissions.
- `numeric-guard` blocks invented numbers.
- Acceptance #4 passes, and the live eval run is recorded.

### 6.8 Monthly insights
- [ ] `apps/api/src/infra/db/schema/ai.ts`: add `insights` and a migration
- [ ] `apps/api/src/modules/ai/insights/metrics.repository.ts`, `insights.service.ts`, `insights.processor.ts`,
      `insights.controller.ts`
- [ ] `apps/api/src/modules/ai/prompts/insights.prompt.ts`
- [ ] `apps/api/test/insights.int-spec.ts`
- [ ] `apps/web/src/features/reports/insight-card.tsx` (on the dashboard)

**Verify:** the metrics equal SQL fixtures, the narrative passes `numeric-guard`, regenerating is
quota-limited, and the job is idempotent per `(user, month)`.

### 6.9 (C) Anomalies and subscriptions
- [ ] `apps/api/src/modules/ai/insights/domain/duplicate-detector.ts`, `large-charge-detector.ts` (z-score per category),
      `subscription-detector.ts`, each with a `*.spec.ts`

**Verify:** unit tests on synthetic series flag the planted duplicates, outliers and monthly subscriptions.

---

## Phase 7: Polish and delivery

### 7.1 Demo sandbox
- [ ] `apps/api/src/modules/demo/demo.module.ts`, `demo.service.ts`, `demo-seed.ts` (3 months of realistic data), `demo.controller.ts`
- [ ] Add demo expiry to `apps/api/src/modules/maintenance/maintenance.processor.ts`
- [ ] `apps/api/test/demo.int-spec.ts`
- [ ] `apps/web/src/app/(auth)/login/page.tsx`: add a "Try the demo" button

**Verify:** two demo sessions get isolated data, the AI demo quota is 20/day, `DELETE /me` returns
DEMO_RESTRICTED, and the cleanup job removes expired sandboxes and their S3 objects.

### 7.2 Retention and maintenance
- [ ] `apps/api/src/modules/maintenance/maintenance.module.ts`, `maintenance.processor.ts`, `retention.repository.ts`
- [ ] `apps/api/test/maintenance.int-spec.ts`

**Verify:** each retention rule in ARCHITECTURE §3.4 deletes exactly the eligible rows, and
`purged_through_version` advances.

### 7.3 Admin (C)
- [ ] `apps/api/src/modules/admin/admin.module.ts`, `admin.controller.ts`, `admin.service.ts`
- [ ] `apps/api/src/infra/db/migrations/*_ai_usage_daily_view.sql`
- [ ] `apps/web/src/app/(app)/admin/page.tsx`
- [ ] `apps/api/test/admin.int-spec.ts`

**Verify:** a non-admin gets 403, and the usage totals equal the log fixtures.

### 7.4 Observability
- [ ] `apps/api/src/infra/sentry/sentry.ts`, `apps/web/sentry.client.config.ts`, `apps/web/sentry.server.config.ts`, `apps/mobile/src/lib/sentry.ts`

**Verify:** a thrown test error appears in Sentry with its `requestId` and without PII.

### 7.5 Deployment
- [ ] `.github/workflows/deploy.yml` (on merge to `main`: run migrations, deploy the API and worker, Vercel picks up the web)
- [ ] `fly.toml` or `railway.json`; `apps/web/vercel.json`
- [ ] `apps/mobile/eas.json` profiles (preview, production)
- [ ] `docs/deployment.md` (Neon, R2, Redis and secrets checklist)

**Verify:** a merge to `main` deploys, the live `/v1/health/ready` returns 200, and the web demo login works
end to end.

### 7.6 Documentation and portfolio
- [ ] `README.md` (overview, architecture diagram, one-command setup, AI design decisions, eval results, screenshots)
- [ ] `docs/architecture.svg`
- [ ] `docs/acceptance.md` (each SRS §10 criterion → test file or manual script, with status)
- [ ] `docs/ai-design.md`
- [ ] `docs/screenshots/*`, plus a link to the demo video

**Verify:** a fresh clone followed by `pnpm install && pnpm dev:setup && pnpm dev` works on a clean machine, and
every row in `docs/acceptance.md` is green.

---

## Acceptance criteria mapping (SRS §10)
| # | Criterion | Covered by |
|---|---|---|
| 1 | All Must requirements tested | `docs/acceptance.md` (7.6) |
| 2 | Offline mobile → web, no duplicates | 5.6 |
| 3 | Receipt photo → confirmable pre-filled expense | 4.4 |
| 4 | Chat answers 5 questions matching SQL | 6.7 |
| 5 | Cross-user tests for all endpoints and AI tools | 1.10, extended in 3.4, 6.7 |
| 6 | CI green, live demo, README | 1.11, 7.5, 7.6 |
