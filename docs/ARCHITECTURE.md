# Architecture

This document is the technical reference for data schemas, API contracts and dependency rules. Requirements IDs
(FR-*, NFR-*) refer to [requirements.md](requirements.md). Coding conventions live in [CLAUDE.md](../CLAUDE.md), and
the build order lives in [PLAN.md](PLAN.md).

---

## 1. System overview

```
 Browser ──HTTPS──▶ Next.js web (Vercel)                       Expo app (iOS/Android)
                    └─ BFF /api/* : cookie → Bearer ─┐          └─ SQLite + outbox ─┐  Bearer (SecureStore)
                                                     ▼                              ▼
                              NestJS API  /v1  (HTTP process: main.ts)
                              auth · users · expenses · categories · tags · budgets · recurring
                              reports · fx · sync · files · ai · demo · admin · health
                              NestJS worker (worker.ts): BullMQ processors
                                 │            │              │                │
                            PostgreSQL     Redis        S3 (MinIO/R2)    Gemini API
                            (Neon)     (queues, cache,  receipts,        (via LlmProvider)
                                       rate limits)     exports
```

### Principles
1. **Modular monolith.** There is one deployable API. Bounded modules talk to each other through public service
   interfaces and domain events.
2. **Contract-first.** The Zod schemas in `@expenses/shared` are the only definition of the API. They drive
   validation, OpenAPI and the typed client.
3. **User scoping is structural.** The `userId` always comes from the authenticated context and every query
   filters by it.
4. **Offline-first mobile.** The client generates UUIDv7 ids, keeps an outbox of operations, and uses a per-user
   monotonic version as the delta cursor.
5. **Human-in-the-loop AI.** AI returns drafts and numbers come from code. Every call goes through a guarded gateway.

### Runtime processes
| Process | Entrypoint | Notes |
|---|---|---|
| API HTTP | `apps/api/src/main.ts` | Stateless and horizontally scalable |
| Worker | `apps/api/src/worker.ts` | BullMQ processors. With `RUN_WORKERS=true`, they run inside the HTTP process (free tier). |
| Web | `apps/web` | Next.js server. Route handlers act as the BFF. |
| Mobile | `apps/mobile` | Expo / EAS builds |

Local dev uses Docker Compose with postgres:17, redis:7, minio (plus a bucket-init container) and mailpit.
Upstream MinIO stopped publishing images, so the MinIO containers use `cgr.dev/chainguard/minio`. PostgreSQL is
published on port 5433, which leaves 5432 to a PostgreSQL installed on the host. The `full` profile also
builds the API's image (`apps/api/Dockerfile`), migrates and seeds the database, and runs it. A deployment
runs the same migrate and seed commands from that image before starting it.
Production runs the web app on Vercel, the API and worker on Railway or Fly.io, Postgres on Neon, Redis
alongside the API, object storage on Cloudflare R2, and mobile builds on EAS.

---

## 2. Dependency rules

These are enforced by `.dependency-cruiser.cjs` (`pnpm deps:check`, run in CI), and by ESLint
(`eslint.boundaries.js`) for the two that are about what code does with an import: who writes to a table, and
`clients-use-api-client`. `packages/config/test` shows each rule refusing a violation.

### 2.1 Workspace level
| From | May import | Must not import |
|---|---|---|
| `packages/shared` | `zod` only | anything else, including other workspace packages |
| `packages/api-client` | `@expenses/shared` | apps, any Node/RN/Next-specific module |
| `packages/config` | dev tooling only | runtime packages |
| `apps/*` | `@expenses/shared`, `@expenses/api-client`, their own deps | another app's source |

### 2.2 API layers (inside `apps/api/src`)
```
controller ──▶ service ──▶ domain/ (pure)
                 │  └────▶ other module's index.ts (service interface / events)
                 └───────▶ repository ──▶ infra/db (client + schema)
common/  ◀── used by everything; imports nothing from modules/ or infra/
infra/   ◀── used by repositories/services; imports nothing from modules/
```
| Rule | Detail |
|---|---|
| `no-cross-module-internals` | `modules/A/**` may import `modules/B/index.ts`, never other files under `modules/B/**` |
| `modules-through-index` | Code outside `modules/**`, such as `app.module.ts`, imports a module through its `index.ts` too |
| `controllers-no-repositories` | `*.controller.ts` never imports `*.repository.ts` or `infra/db/**` |
| `schema-only-in-repositories` | `infra/db/schema/**` is imported only by `*.repository.ts`, `infra/db/**`, seeds and migrations. Writes to a table happen only in the module that owns it (see §3 ownership). |
| `pure-domain` | `modules/*/domain/**` imports only `@expenses/shared` and sibling domain files: no `@nestjs/*`, `drizzle-orm`, `infra/**` or Node I/O |
| `common-is-leaf` | `common/**` does not import `modules/**` or `infra/**` |
| `infra-no-modules` | `infra/**` does not import `modules/**` |
| `llm-sdk-isolated` | `@google/genai` is imported only under `modules/ai/provider/**` |
| `s3-sdk-isolated` | `@aws-sdk/*` is imported only under `infra/storage/**` |
| `no-circular` | No dependency cycles anywhere |

### 2.3 Web and mobile
| Rule | Detail |
|---|---|
| `web-server-only` | `apps/web/src/server/**` imports `server-only` and is used only from route handlers or server components |
| `web-features-isolated` | `features/A` does not import `features/B` internals. Shared UI goes in `components/`, helpers in `lib/`. |
| `mobile-db-access` | `apps/mobile/src/db/**` is imported only by `src/sync/**` and `src/features/*/*.repository.ts` |
| `clients-use-api-client` | Web and mobile call the API only through `@expenses/api-client`, never with raw `fetch` to the API |

---

## 3. Data model (PostgreSQL)

### 3.1 Conventions
- Primary keys are `uuid`. Syncable entities (`expenses`, `categories`, `tags`) use **client-generated UUIDv7**.
  Server-only entities use server-generated UUIDv7.
- Money is `bigint` minor units plus `char(3)` ISO 4217 currency, with a `CHECK (amount_minor > 0)` constraint.
  The API exposes these as JS `number`, which is safe below 2^53.
- FX rates are `numeric(20,10)` and travel through the API as decimal strings.
- `occurred_on` is a `date` (the user's local calendar day). Every other time is `timestamptz` in UTC.
- Every user-owned table has `user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE`.
- Syncable tables carry `version bigint NOT NULL`, `updated_at` and `deleted_at` (soft delete).
- Columns are snake_case in SQL and camelCase in TypeScript (Drizzle `casing: 'snake_case'`).
- Text columns with a fixed set of values (such as `role` or `source`) have a CHECK constraint.
- Required extensions: `citext`, `pg_trgm`.

### 3.2 Table ownership
| Module | Owns (writes) |
|---|---|
| auth | `refresh_tokens`, `password_reset_tokens`, `oauth_accounts` |
| users | `users`, `user_sync_state`, `push_tokens` |
| categories | `categories`, `default_categories` |
| tags | `tags` |
| expenses | `expenses`, `expense_tags` |
| budgets | `budgets`, `budget_alerts_sent` |
| recurring | `recurring_rules` |
| fx | `fx_rates` |
| sync | `sync_operations` (it writes entity rows by calling the owning modules' services) |
| files | `receipts` |
| ai | `ai_request_logs`, `merchant_category_rules`, `category_suggestion_events`, `insights` |
| maintenance | No tables. It hard-deletes rows for retention (§3.4) through the owning modules' services. |

Two parts of `/me` live outside the users module, which can't import what they need: `DELETE /me` is in the **auth**
module, because it checks the password, and `GET /me/export` is in the **reports** module, which reads every kind of
record through the owning modules' services and streams it as JSON.

`reports` and the `ai/assistant` tools may **read** any user-scoped table through their own repositories, and
every such query must be filtered by `user_id`. `expenses` also reads `tags`, to leave deleted ones out of
`tagIds` and the tag filter.

### 3.3 Tables

#### `users`
| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| id | uuid | no | | PK |
| email | citext | no | | unique |
| password_hash | text | yes | | Argon2id. Null for social-only accounts. |
| email_verified_at | timestamptz | yes | | |
| role | text | no | `'user'` | `user \| admin` |
| status | text | no | `'active'` | `active \| disabled` |
| default_currency | char(3) | no | | |
| time_zone | text | no | | IANA name, validated with `Intl` |
| locale | text | no | `'en'` | |
| ai_enabled | boolean | no | `false` | |
| ai_consent_at | timestamptz | yes | | Required before AI can be turned on (FR-GR-6) |
| ai_daily_request_limit | integer | yes | | Overrides the default quota |
| budget_thresholds | integer[] | no | `{80,100}` | FR-BUD-3 |
| is_demo | boolean | no | `false` | |
| demo_expires_at | timestamptz | yes | | |
| created_at / updated_at | timestamptz | no | `now()` | |

#### `refresh_tokens`
id uuid PK, user_id, family_id uuid, token_hash text unique (SHA-256 of a 256-bit token),
device_info text (≤ 200 characters),
created_at, expires_at (30d), revoked_at, replaced_by_id uuid.
Index: `(user_id)`, `(family_id)`.
- **Rotation:** each refresh revokes the presented token and issues a new one in the same family.
- **Reuse detection:** presenting a rotated token **after a 30-second grace window** revokes the whole family.
  Within the window, the server returns the same replacement token (with a new access token), so two concurrent
  refreshes don't log the user out. It stops doing so once the replacement is itself rotated or revoked.
- **Replacement tokens are derived:** a login's first token is random, and each rotation's token is
  `HMAC-SHA256(key, previous token)`, with the key derived from `JWT_SECRET`. That lets the server repeat a
  replacement without storing any token.
- **Sign-out** revokes the whole family. A revoked token that was never rotated is refused and revokes nothing.
- **Locking:** every rotation and revocation holds a per-user advisory lock for its transaction, so revoking a
  family can't miss a token that is being rotated at that moment.

#### `password_reset_tokens`
id, user_id, token_hash unique (SHA-256 of a 256-bit token), expires_at (1h), used_at, created_at. Index: `(user_id)`.
- **One link at a time:** asking again deletes the user's unused tokens, so only the latest email works.
- **Single use:** a token is consumed by one `UPDATE … WHERE used_at IS NULL AND expires_at > now()`, so two requests with
  the same token can't both succeed.
- **In the email**, the token follows a `#` (`/reset-password#token=…`), so no server and no `Referer` header sees it.
- **No enumeration:** the answer to asking for a link is the same whether or not the address has an account, and the
  email is sent after the answer.

#### `oauth_accounts` (C)
Not created yet: no milestone uses social login.
id, user_id, provider text, provider_user_id text, created_at. Unique `(provider, provider_user_id)`.

#### `user_sync_state`
| Column | Type | Notes |
|---|---|---|
| user_id | uuid PK | |
| last_version | bigint, default 0 | Per-user monotonic counter |
| purged_through_version | bigint, default 0 | The highest version whose tombstones have been hard-deleted |

**Version allocation:** every write to a syncable row calls
`bumpVersion(tx, userId)`, which runs `UPDATE user_sync_state SET last_version = last_version + 1 WHERE user_id = $1 RETURNING last_version`
inside the write transaction. The row lock serializes that user's writes, so commit order matches version order
and the delta cursor can't skip anything. The helper lives in `apps/api/src/infra/db/sync-version.ts`.

#### `default_categories`
key text PK (for example `groceries`), name, color char(7), icon text, sort_order int. These are copied into
`categories` for each user when they register, by a `user.registered` listener that registration waits for. Each
copy gets its own version. If copying fails, the failure is logged and the account is created without them.
Registration copies whatever the table holds, so every environment needs `db:seed`.

#### `categories`
| Column | Type | Null | Notes |
|---|---|---|---|
| id | uuid | no | PK, client UUIDv7 |
| user_id | uuid | no | |
| default_key | text | yes | Set when the row was copied from `default_categories` |
| name | text | no | 1–40 characters |
| color | char(7) | no | `#RRGGBB` |
| icon | text | yes | ≤ 64 characters |
| archived_at | timestamptz | yes | Archived categories stay valid on existing expenses |
| version | bigint | no | |
| created_at / updated_at / deleted_at | timestamptz | | |

Indexes:
- unique `(user_id, lower(name)) WHERE deleted_at IS NULL AND archived_at IS NULL`
- unique `(user_id, default_key) WHERE default_key IS NOT NULL`: copying the defaults is safe to repeat
- `(user_id, version)`: delta sync

#### `tags` / `expense_tags`
- `tags`: id (client UUIDv7), user_id, name (1–30 characters), version, created_at, updated_at, deleted_at.
  Unique index `(user_id, lower(name)) WHERE deleted_at IS NULL`. Index `(user_id, version)`.
  Deleting a tag keeps its `expense_tags` links, so reads of an expense must leave deleted tags out of `tagIds`.
- `expense_tags`: expense_id → expenses ON DELETE CASCADE, tag_id → tags ON DELETE CASCADE, PK `(expense_id, tag_id)`.
  Index `(tag_id)`. An expense has at most 10 tags.

#### `expenses`
| Column | Type | Null | Notes |
|---|---|---|---|
| id | uuid | no | PK, client UUIDv7 (FR-EXP-3) |
| user_id | uuid | no | |
| amount_minor | bigint | no | `> 0` |
| currency | char(3) | no | |
| fx_rate | numeric(20,10) | no | 1 when the currency matches the default |
| fx_source | text | no | `identity \| table \| manual` |
| amount_default_minor | bigint | no | `>= 0`. Converted with half-even rounding. Reports use this column. |
| default_currency | char(3) | no | The user's default currency at the time of conversion |
| occurred_on | date | no | |
| category_id | uuid | yes | FK → categories ON DELETE SET NULL. Null means "Uncategorized". |
| merchant | text | yes | ≤ 120 characters |
| merchant_normalized | text | yes | Lowercase, no punctuation, store numbers or accents on Latin letters (`domain/merchant-normalize.ts`) |
| note | text | yes | ≤ 1000 characters |
| source | text | no | `manual \| receipt \| nl \| recurring \| import \| demo` |
| recurring_rule_id | uuid | yes | FK → recurring_rules ON DELETE SET NULL (added with that table) |
| version | bigint | no | |
| field_versions | jsonb | no | `{ "<field>": <version> }` for field-level merges |
| search_tsv | tsvector | | `GENERATED ALWAYS AS (to_tsvector('simple', coalesce(merchant,'') \|\| ' ' \|\| coalesce(note,''))) STORED` |
| created_at / updated_at / deleted_at | timestamptz | | |

Indexes:
- `(user_id, occurred_on DESC, id DESC) WHERE deleted_at IS NULL`: list and pagination
- `(user_id, version)`: delta sync
- `(user_id, category_id, occurred_on) WHERE deleted_at IS NULL`: reports and budgets
- `GIN (search_tsv)`: FR-EXP-5
- `GIN (merchant_normalized gin_trgm_ops)`: merchant matching for FR-AI-9

**FX conversion** (`@expenses/shared/money/convert.ts`) is
`amountDefaultMinor = roundHalfEven(amountMinor × rate × 10^(exp(default) − exp(currency)))`. It uses BigInt
fixed-point arithmetic at scale 10^10 and no floats. The rate comes from one of three places:
1. 1 (`identity`) when the expense is in the default currency
2. the rate the client supplied (`manual`)
3. the `fx_rates` row on or before `occurred_on` (`table`)

If none is available, the request fails with `FX_RATE_UNAVAILABLE`.

#### `budgets`
id, user_id, category_id (null means the overall budget), limit_minor bigint `> 0`, currency (always the user's
default), start_month date (first of month), end_month date (null means open-ended), created_at, updated_at.
Unique `(user_id, category_id, start_month)` with `NULLS NOT DISTINCT`. For a given month, the active budget is
the row with the greatest `start_month ≤ month` whose `end_month` is null or `≥ month`.

#### `budget_alerts_sent`
budget_id → budgets ON DELETE CASCADE, month date, threshold int, sent_at. The PK `(budget_id, month, threshold)`
makes each alert idempotent.

#### `recurring_rules`
| Column | Type | Notes |
|---|---|---|
| id, user_id | uuid | |
| template | jsonb | `{ amountMinor, currency, categoryId, merchant, note, tagIds }`, validated by the shared schema |
| frequency | text | `daily \| weekly \| monthly \| yearly` |
| interval | int, default 1 | Every N periods |
| anchor_date | date | First occurrence. For monthly and yearly rules, its day-of-month is kept and clamped to the month's last day. |
| end_date | date, null | |
| next_run_on | date | Indexed `(next_run_on) WHERE paused_at IS NULL` |
| last_generated_on | date, null | |
| paused_at | timestamptz, null | |
| version, created_at, updated_at | | |

The generator creates expenses with `id = uuidv5(NAMESPACE, ruleId + ':' + occurrenceDate)`, so generation is
idempotent. It catches up at most 31 missed occurrences per run, and "today" is evaluated in the user's time zone.

#### `receipts`
id (server), user_id, expense_id (null until attached, FK ON DELETE SET NULL), storage_key text unique
(`receipts/{userId}/{receiptId}`), content_type, size_bytes int, sha256 char(64), status, parsed_result jsonb,
error_code text, created_at, updated_at.
- `status` is one of `pending_upload \| uploaded \| processing \| parsed \| failed`.
- Index: `(user_id, sha256)`, which serves as the AI cache lookup (FR-GR-7).
- Orphans (no expense after 7 days) are purged.

#### `sync_operations`
op_id uuid PK, user_id, entity text, entity_id uuid, result jsonb (the per-op result returned to the client),
created_at. This is the idempotency ledger for FR-SYNC-4. Rows are purged after 30 days.

#### `merchant_category_rules`
id, user_id, merchant_normalized, category_id → categories ON DELETE CASCADE, source (`user \| learned`), hit_count int,
updated_at. Unique `(user_id, merchant_normalized)`.

#### `category_suggestion_events`
id, user_id, expense_id (null), input_hash char(64), suggested_category_id, source (`rule \| merchant \| llm`),
confidence numeric(4,3), accepted_category_id (null), outcome (`pending \| accepted \| rejected \| ignored`),
created_at, resolved_at.

#### `ai_request_logs`
id, user_id, feature (`receipt \| categorize \| nl_entry \| chat \| insights`), provider, model, prompt_version,
tokens_in int, tokens_out int, cost_estimate_micros bigint (µUSD), latency_ms int, cache_hit boolean,
status (`ok \| invalid_output \| provider_error \| timeout \| rejected`), error_code, created_at.
Index `(user_id, created_at)` and `(created_at)`. Retained for 90 days. **This table never stores prompt or
response content.**

#### `insights`
id, user_id, month date, metrics jsonb (computed in SQL), narrative text, model, prompt_version, created_at.
Unique `(user_id, month)`.

#### `fx_rates`
rate_date date, base char(3), quote char(3), rate numeric(20,10), source text. PK `(rate_date, base, quote)`.
Filled daily from Frankfurter (ECB). Cross rates are derived through EUR.

#### `push_tokens`
id, user_id, expo_token text unique, platform (`ios \| android`), created_at, last_seen_at.

### 3.4 Retention jobs (the `maintenance` queue, daily)
| Data | Rule |
|---|---|
| Soft-deleted expenses, categories and tags | Hard-deleted 30 days after `deleted_at`. Afterwards `user_sync_state.purged_through_version` is raised to the max version purged. |
| `sync_operations` | Older than 30 days |
| `ai_request_logs` | Older than 90 days |
| Orphan `receipts` and their S3 objects | No expense attached after 7 days |
| Demo users | `demo_expires_at < now()`: cascade delete plus S3 purge |
| Deleted accounts | S3 prefix `receipts/{userId}/` purged |

### 3.5 Redis keys
| Key | Purpose | TTL |
|---|---|---|
| `rl:{limit}:{id}`, `rl:{limit}:{route}:{id}` | Throttler counters. The storage library wraps each as `{key:limit}:hits` and `:blocked`. An email appears only as its SHA-256. | Window length |
| `ai:quota:{userId}:{yyyy-mm-dd}` | Daily AI request and token counters (UTC day) | 48h |
| `ai:cache:{feature}:{model}:{promptVersion}:{sha256(input)}` | Cached validated AI output | 7d (receipts 30d) |
| `bull:*` | BullMQ | |

### 3.6 Mobile local schema (expo-sqlite, Drizzle)
- `expenses`, `categories` and `tags` mirror the server fields that clients need, plus these local columns:
  - `sync_status`: `synced \| pending \| failed`
  - `base_version`: the server version the local edit started from
  - `last_error`: text
- `expense_tags`: the local join table
- `outbox`: `op_id PK`, `entity`, `entity_id`, `op` (`upsert\|delete`), `base_version`, `changed_fields` (JSON),
  `payload` (JSON), `attempts`, `next_attempt_at`, `last_error`, `created_at`
- `sync_meta`: `key PK`, `value`. It holds `cursor`, `last_pull_at` and `user_id`.

Money is stored as SQLite `INTEGER`. Dates are TEXT `YYYY-MM-DD` and timestamps are TEXT ISO strings.

---

## 4. Sync protocol (FR-SYNC-1…6)

### 4.1 Client loop
1. A local write updates the row (`sync_status='pending'`) and appends an outbox op in **one SQLite
   transaction**. The UI updates immediately (NFR-PERF-2: under 100 ms).
2. A sync is triggered on network regain, app foreground, a background task (about every 15 min), after any local
   write (debounced 2s), or by manual retry.
3. **Push first.** Send up to 100 outbox ops in `created_at` order and apply each per-op result.
4. **Then pull.** `GET /v1/sync/pull?cursor` repeats until `hasMore=false`. A remote row whose local copy still has
   pending outbox ops keeps the local values for its pending changed fields.
5. On a network error or 5xx, back off exponentially (2s → 5 min, with jitter). A `rejected` result marks the row
   `failed` and shows a retry action.

### 4.2 Server push algorithm (one DB transaction per op)
1. If `sync_operations` already has the `opId`, return the stored result with status **`duplicate`**.
2. Look up the entity by `id`. If the row exists **under another user**, return `rejected` / `ID_CONFLICT`.
3. **upsert, row absent:** insert with a new version. Unique-name collisions on categories or tags get a ` (2)`
   suffix, and the client accepts the returned record. Result: **`applied`**.
   Open: the REST endpoints refuse to give an expense an archived category. A push has to accept it, since the
   device may have chosen it before learning it was archived.
4. **upsert, row tombstoned:** result **`deleted`**, returning the tombstone. A delete beats a concurrent edit.
5. **upsert, row live:** for each field in `changedFields`:
   - If `field_versions[f] > baseVersion`, the server changed that field after the client's base. That's a
     conflict: the client value still wins because this write is processed last, and the previous server value
     is recorded in `overwritten`.
   - Fields not in `changedFields` keep their server values (field-level merge).
   - The result is **`applied`** if there were no conflicts, otherwise **`merged`**.
6. **delete:** set `deleted_at` and bump the version. Deleting an absent or already-deleted row is still `applied`.
7. Validation failure: **`rejected`** with an error code and field errors.
8. Persist the result in `sync_operations` and emit `expense.changed` / `category.changed` / `tag.changed`.

### 4.3 Pull
Pull returns rows from `expenses`, `categories` and `tags` with `version > cursor`, ordered by version, up to
`limit` (default 500, max 1000), with `nextCursor = max(version)` among the rows returned. If
`cursor < purged_through_version` (and `cursor > 0`), the server returns **410 `SYNC_CURSOR_EXPIRED`**. The client
then wipes its synced rows (keeping pending ones) and pulls from cursor 0.

---

## 5. API contracts

### 5.1 Conventions
- **Base and format:** the base URL is `https://<api>/v1` and every body is JSON (`application/json; charset=utf-8`)
  with camelCase keys. OpenAPI JSON is served at `/v1/openapi.json` and Swagger UI at `/v1/docs`.
- **Auth:** `Authorization: Bearer <accessToken>` (a JWT, 15 min, `sub=userId`, `role`, `demo`). Every route
  except auth, health and docs requires it.
- **Request ids:** the server echoes the client's `X-Request-Id` or generates a UUIDv7, and logs it. A client id is
  accepted only if it is 1–128 characters of `A-Z a-z 0-9 . _ : -`.
- **Shared scalar types:** Money is `{ amountMinor: int>0, currency: /^[A-Z]{3}$/ }`, LocalDate is
  `"YYYY-MM-DD"`, Timestamp is ISO-8601 UTC ending in `Z`, and Uuid is an RFC 4122 string, lowercased on input. Text may not contain the NUL
  character.
- **Pagination:** `?limit=` (1–100, default 50) and `&cursor=` return `{ items: T[], nextCursor: string | null }`.
  The cursor is opaque base64url encoding `{ sort, k: lastSortValue, id: lastId, f: filtersHash }`, where
  `sort` includes the direction and `k` is the value as the database writes it (microseconds included). Reusing
  it with different filters or sort gives `VALIDATION_FAILED`. `limit` may change between pages.
- **Ownership:** a resource owned by another user always returns `404 NOT_FOUND`.
- **Optimistic concurrency:** a PATCH body includes `expectedVersion`. If it doesn't match, the server returns
  `409 VERSION_CONFLICT`, with the current resource in `details.current`.

### 5.2 Core resource shapes (`packages/shared/src/contracts`)
```ts
Expense = {
  id: Uuid; amountMinor: number; currency: string;
  fxRate: string; fxSource: 'identity'|'table'|'manual';
  amountDefaultMinor: number; defaultCurrency: string;
  occurredOn: LocalDate; categoryId: Uuid|null; merchant: string|null; note: string|null;
  tagIds: Uuid[]; receiptIds: Uuid[];
  source: 'manual'|'receipt'|'nl'|'recurring'|'import'|'demo'; recurringRuleId: Uuid|null;
  version: number; createdAt: Timestamp; updatedAt: Timestamp; deletedAt: Timestamp|null;
}
CreateExpense = { id: Uuid; amountMinor; currency; occurredOn; categoryId?; merchant?; note?; tagIds?(≤10);
                  fxRate?: decimal string (only if currency ≠ default); source?: 'manual'|'receipt'|'nl';
                  receiptId?: Uuid; suggestionId?: Uuid }
UpdateExpense = Partial<Omit<CreateExpense,'id'|'source'>> & { expectedVersion: number }
Category = { id; name; color; icon: string|null; defaultKey: string|null; archivedAt: Timestamp|null; version; updatedAt; deletedAt }
Tag      = { id; name; version; updatedAt; deletedAt }
Budget   = { id; categoryId: Uuid|null; limitMinor; currency; startMonth: 'YYYY-MM'; endMonth: 'YYYY-MM'|null }
BudgetProgress = Budget & { month: 'YYYY-MM'; spentMinor: number; pct: number /*integer, floor*/; status: 'ok'|'near'|'over' }
Me = { id; email; defaultCurrency; timeZone; locale; aiEnabled; aiConsentAt: Timestamp|null; budgetThresholds: number[];
       role: 'user'|'admin'; isDemo: boolean }
```
Here `pct` is an integer percentage. Status is `near` when `pct ≥ min(thresholds)` and `over` when `pct ≥ 100`.

### 5.3 Endpoints
`🔓` marks a public route. Everything else needs a Bearer token.

**Auth & account**
| Method & path | Request | Success | Notable errors |
|---|---|---|---|
| 🔓 POST `/auth/register` | `{ email, password(12–128), defaultCurrency, timeZone, locale? }` | 201 `{ user: Me, tokens }` | 409 EMAIL_TAKEN, 422 |
| 🔓 POST `/auth/login` | `{ email, password, deviceInfo? }` | 200 `{ user: Me, tokens }` | 401 INVALID_CREDENTIALS (same response for an unknown email), 403 ACCOUNT_DISABLED |
| 🔓 POST `/auth/refresh` | `{ refreshToken }` | 200 `{ tokens }` | 401 UNAUTHENTICATED (expired, revoked or reused) |
| POST `/auth/logout` | `{ refreshToken }` | 204 | |
| 🔓 POST `/auth/password/forgot` | `{ email }` | 202 (always) | 429 |
| 🔓 POST `/auth/password/reset` | `{ token, newPassword }` | 204; all of the user's refresh tokens are revoked | 422 (invalid or expired token) |
| 🔓 POST `/auth/demo` | none | 201 `{ user: Me, tokens }`: a fresh sandbox, 24h | 429 |
| GET `/me` | none | 200 `Me` | |
| PATCH `/me` | `{ defaultCurrency?, timeZone?, locale?, budgetThresholds?, aiEnabled?, aiConsent?: true }` | 200 `Me`. A currency change queues an FX recompute (PLAN 6.5). Until then, expenses already converted keep the currency they were converted to. | 422. Setting `aiEnabled:true` without consent → 403 AI_DISABLED. |
| DELETE `/me` | `{ password }` | 204. Every row the user owns goes with the account (foreign key cascades), and `user.deleted` is emitted. Limited like signing in. | 401 INVALID_CREDENTIALS, 403 DEMO_RESTRICTED |
| GET `/me/export` | none | 200 streamed `application/json` (`{ version, exportedAt, user, categories, tags, expenses }`, written as it is read, saved as `expenses-data.json`). Receipts will appear as 5-minute signed URLs (NFR-PRIV-1, PLAN 3.4). | |
| POST `/me/push-tokens` | `{ expoToken, platform }` | 204 (upsert) | |

`tokens = { accessToken, accessTokenExpiresAt, refreshToken, refreshTokenExpiresAt }`.

**Expenses**
| Method & path | Request | Success | Notable errors |
|---|---|---|---|
| GET `/expenses` | Query: `from, to` (LocalDate), `categoryId` (repeatable, `none` = uncategorized), `tagId` (repeatable), `minAmount, maxAmount` (minor, default currency), `merchant` (prefix/trigram), `q` (word prefixes), `sort=occurredOn\|amount\|createdAt`, `order=asc\|desc`, `limit, cursor` | 200 `Page<Expense>` | 422 |
| POST `/expenses` | `CreateExpense` | **201** created; **200** if the same `id` already exists for this user with an equal payload (replay) | 409 ID_CONFLICT (id exists with a different payload or for another user), 422, 422 FX_RATE_UNAVAILABLE |
| GET `/expenses/:id` | none | 200 `Expense` | 404 |
| PATCH `/expenses/:id` | `UpdateExpense` | 200 `Expense` | 404, 409 VERSION_CONFLICT, 422 |
| DELETE `/expenses/:id` | none | 204 (soft delete, idempotent) | 404 |
| GET `/expenses/export.csv` | The same filters as the list | 200 `text/csv`, streamed. Cells starting with `= + - @ \t \r` are prefixed with `'`. | 422 |
| POST `/expenses/import` (C) | multipart CSV ≤ 5 MB / 10k rows + column mapping | 200 `{ imported, skipped, errors[] }` | 413, 415, 422 |

**Categories, tags, budgets, recurring**
| Method & path | Request | Success | Notable errors |
|---|---|---|---|
| GET `/categories?includeArchived=` | none | 200 `Category[]` | |
| POST `/categories` | `{ id, name, color, icon? }` | 201 (200 on idempotent replay) | 409 NAME_TAKEN |
| PATCH `/categories/:id` | `{ name?, color?, icon?, expectedVersion }` | 200 | 404, 409 |
| POST `/categories/:id/archive` · `/unarchive` | none | 200 `Category` | 404 |
| GET `/tags` · POST `/tags` `{id,name}` · PATCH `/tags/:id` · DELETE `/tags/:id` | | 200 / 201 / 200 / 204 | 409 NAME_TAKEN |
| GET `/budgets?month=YYYY-MM` | none | 200 `BudgetProgress[]` (overall budget first) | |
| PUT `/budgets` | `{ categoryId: Uuid\|null, limitMinor, startMonth, endMonth? }` | 200 `Budget` (upsert) | 422 |
| DELETE `/budgets/:id` | none | 204 | 404 |
| GET/POST `/recurring-rules` · GET/PATCH/DELETE `/recurring-rules/:id` | `{ template, frequency, interval, anchorDate, endDate? }` | 200/201/200/204 | 404, 422 |
| POST `/recurring-rules/:id/pause` · `/resume` | none | 200 | 404 |

How category and tag writes behave:
- A repeated create is a replay (200) only if the stored row still matches the request and isn't deleted.
  Otherwise it is ID_CONFLICT.
- A request that would change nothing (a PATCH with the current values, archiving an archived category, deleting
  a deleted tag) writes nothing and allocates no version.
- Both lists are ordered by name, ignoring case, and leave out deleted rows.
- A path `:id` that isn't a UUID is `NOT_FOUND`.
- Writes take the user's `user_sync_state` row lock before reading (`lockUserWrites`), the same lock
  `bumpVersion` takes, so a check can't be overtaken by another write.

How expense requests behave:
- A repeated create is a replay if the stored expense isn't deleted and equals what the request sends. It is
  checked first, so it succeeds even if a tag has since been deleted or the default currency changed.
- A category or tag that isn't the user's is `VALIDATION_FAILED` on that field, and so is giving an expense an
  archived category. One it already has stays valid. `receiptId` and `suggestionId` are refused until receipts
  and suggestions exist.
- While an expense keeps its currency, an edit also keeps its rate and the `default_currency` it was converted
  into, so changing the amount needs no new rate even after the user's default changes. A new currency or rate
  converts into the current default. Until the recompute job exists (PLAN 6.5), expenses from before such a
  change stay in the old currency, so amount filters and sorting compare different currencies.
- A PATCH that changes nothing writes nothing. Sorting ties are broken by id.
- Filters: `from`, `to`, `minAmount` and `maxAmount` are inclusive. Repeated `categoryId` values mean any of
  them, and repeated `tagId` values mean all of them. `merchant` is normalized, then matched as a prefix or by
  trigram similarity.
- `q` is for searching while typing: each of its words has to start a word of the merchant or note. It has no
  operators or phrases, and it is sensitive to accents.

**Reports** (aggregated in SQL over `amount_default_minor`, with deleted rows excluded, FR-REP-4)
| Method & path | Response |
|---|---|
| GET `/reports/summary?month=YYYY-MM` | `{ month, currency, totalMinor, count, byCategory: [{ categoryId\|null, totalMinor, count, pctOfTotal }] }`. Without `month`, the current one in the user's time zone. `byCategory` is biggest first, and `pctOfTotal` has one decimal. |
| GET `/reports/trends?granularity=week\|month&from&to` | `{ currency, points: [{ periodStart: LocalDate, totalMinor, count }] }` (weeks start on Monday; empty periods are zero-filled) |
| GET `/reports/compare?from&to` | `{ current: {from,to,totalMinor,byCategory}, previous: {…same length immediately before…}, deltaMinor, deltaPct: number\|null }` |

**Receipts** (files module)
| Method & path | Request | Success | Notable errors |
|---|---|---|---|
| POST `/receipts` | `{ contentType: image/jpeg\|image/png\|image/webp, sizeBytes ≤ 5 MB, sha256 }` | 201 `{ receiptId, uploadUrl, uploadHeaders, expiresAt }` (presigned PUT, 10 min) | 413, 415 |
| POST `/receipts/:id/complete` | `{ parse?: boolean }` | 202 `{ status }`. Verifies that the object exists and matches its size. Queues `receipts.parse` if AI is enabled. | 404, 422 |
| GET `/receipts/:id` | none | 200 `{ id, status, parsedResult: ParsedReceipt\|null, errorCode }` | 404 |
| GET `/receipts/:id/image-url` | none | 200 `{ url, expiresAt }` (signed GET, 5 min) | 404 |

The receipt schemas:

```ts
ParsedReceipt = {
  merchant: string|null;
  date: LocalDate|null;
  total: Money|null;
  tax: Money|null;
  lineItems: { description: string; amountMinor: number|null }[];  // ≤ 50
  uncertainFields: ('merchant'|'date'|'total'|'tax'|'currency')[];
  suggestedCategoryId: Uuid|null;
}
```

**AI** (every route returns 403 AI_DISABLED when AI is off, plus 429 AI_QUOTA_EXCEEDED and 503 AI_UNAVAILABLE)
| Method & path | Request | Success |
|---|---|---|
| POST `/ai/categorize` | `{ merchant (≤120), note? (≤200), amountMinor? }` | 200 `{ suggestionId, categoryId\|null, source: rule\|merchant\|llm, confidence }` |
| POST `/ai/suggestions/:id/feedback` | `{ acceptedCategoryId: Uuid\|null }` | 204 (and learns a merchant rule on accept or correction) |
| POST `/ai/parse-text` | `{ text (≤500) }` | 200 `{ draft: Partial<CreateExpense>, uncertainFields[] }`. The server supplies "today" in the user's time zone (FR-AI-11). |
| POST `/ai/chat` | `{ messages: [{role:'user'\|'assistant', content ≤2000}] (≤20 turns) }` | 200 `text/event-stream`: `event: token {text}` · `event: tool {name, status}` · `event: done {usage}` · `event: error {code}` |
| GET `/insights?month=YYYY-MM` | none | 200 `{ month, metrics, narrative, createdAt }` or 404 |
| POST `/insights/:month/regenerate` | none | 202 (queued; counts against the quota) |

**Sync**
| Method & path | Request | Success |
|---|---|---|
| POST `/sync/push` | `{ ops: SyncOp[] }` (≤100 ops, ≤512 KB) | 200 `{ results: SyncResult[] }` (same order as `ops`) |
| GET `/sync/pull?cursor=<int>&limit=` | none | 200 `{ changes: { expenses: Expense[], categories: Category[], tags: Tag[] }, nextCursor: number, hasMore: boolean }` or 410 SYNC_CURSOR_EXPIRED |

```ts
SyncOp = { opId: Uuid; entity: 'expense'|'category'|'tag'; op: 'upsert'|'delete'; id: Uuid;
           baseVersion: number|null; changedFields: string[]; data?: object /* entity create shape */ }
SyncResult = { opId; status: 'applied'|'merged'|'duplicate'|'deleted'|'rejected';
               record?: Expense|Category|Tag; overwritten?: Record<string, unknown>; error?: ProblemDetails }
```

**Ops and admin**
| Method & path | Notes |
|---|---|
| 🔓 GET `/health` | Liveness: `{ status: 'ok' }` |
| 🔓 GET `/health/ready` | Readiness: pings the DB and Redis. Returns 503 if either fails or doesn't answer within 3 s. |
| GET `/admin/ai-usage?from&to` (admin) | Aggregates from `ai_request_logs` |
| PATCH `/admin/users/:id` (admin) | `{ status?, aiDailyRequestLimit? }` |
| GET/PUT `/admin/default-categories` (admin) | FR-ADM-1 |

### 5.4 Error handling
Every error response is RFC 9457 `application/problem+json`:
```json
{
  "type": "about:blank",
  "title": "Validation failed",
  "status": 422,
  "code": "VALIDATION_FAILED",
  "detail": "One or more fields are invalid.",
  "requestId": "0193…",
  "errors": [{ "path": "amountMinor", "code": "too_small", "message": "Must be greater than 0" }],
  "details": {}
}
```
- `code` is the machine-readable contract (`packages/shared/src/errors/codes.ts`). Clients map `code` to a
  localized, actionable message (NFR-USA-3). They may use `errors[].path` to highlight fields but never display
  `detail` directly.
- `errors[]` appears only for validation failures and mirrors Zod issues (path joined with `.`).
- `details` carries code-specific data, for example `current` for VERSION_CONFLICT or `retryAfterSeconds` for
  rate limits.

| Code | HTTP | When |
|---|---|---|
| MALFORMED_REQUEST | 400 | Unparseable JSON or a wrong content type |
| VALIDATION_FAILED | 422 | Schema validation failed |
| FX_RATE_UNAVAILABLE | 422 | No rate for the currency and date, and none supplied |
| INVALID_CREDENTIALS | 401 | Bad login |
| UNAUTHENTICATED | 401 | Missing, invalid or revoked token |
| TOKEN_EXPIRED | 401 | Access token expired. The client should refresh. |
| FORBIDDEN | 403 | Role not allowed (admin routes) |
| ACCOUNT_DISABLED | 403 | `users.status = disabled` |
| DEMO_RESTRICTED | 403 | Action not allowed for demo users (deleting the account, raising quotas) |
| AI_DISABLED | 403 | AI is off or consent is missing |
| NOT_FOUND | 404 | Missing **or owned by another user** |
| EMAIL_TAKEN | 409 | Registering an existing email |
| ID_CONFLICT | 409 | A client id reused with a different payload or by another user |
| VERSION_CONFLICT | 409 | `expectedVersion` doesn't match |
| NAME_TAKEN | 409 | Duplicate category or tag name |
| SYNC_CURSOR_EXPIRED | 410 | Pull cursor older than the purge horizon |
| PAYLOAD_TOO_LARGE | 413 | Over a size cap (body, image, prompt) |
| UNSUPPORTED_MEDIA_TYPE | 415 | Image or file type not allowed |
| RATE_LIMITED | 429 | Throttled. Sets the `Retry-After` header. |
| AI_QUOTA_EXCEEDED | 429 | Daily AI quota used up |
| INTERNAL | 500 | Unexpected error. The detail is generic and the stack is logged. |
| AI_OUTPUT_INVALID | 502 | Model output failed validation twice |
| AI_UNAVAILABLE | 503 | Provider error or timeout. Non-AI features are unaffected. |
| SERVICE_UNAVAILABLE | 503 | DB or Redis unavailable |

**Implementation:**
- Services throw `AppError(code, { detail?, details?, errors? })` (`apps/api/src/common/errors/app-error.ts`).
- `ProblemDetailsFilter` (global) maps:
  - `AppError` → its code's status
  - `ZodError` → VALIDATION_FAILED
  - `ThrottlerException` → RATE_LIMITED
  - body-parser errors → MALFORMED_REQUEST or PAYLOAD_TOO_LARGE
  - anything else → INTERNAL, logged at `error` level with the stack
- 4xx responses are logged at `info` without bodies.
- `@expenses/api-client` parses problem responses into a typed `ApiError { status, code, errors, details, requestId }`.
  It uses `clientProblemDetailsSchema`, which reads a code it doesn't know as `INTERNAL`, because an installed app
  can be older than the API.

### 5.5 Limits
| Scope | Limit |
|---|---|
| Login, register, forgot password, demo | 5/min per IP and per email, 30/h per IP |
| Authenticated API (general) | 300/min per user |
| AI endpoints | 20/min per user. Daily: 200 requests and 300k tokens (demo users: 20 requests). Override with `users.ai_daily_request_limit`. |
| Receipt uploads | 30/day per user, ≤ 5 MB, JPEG/PNG/WebP. Mobile resizes to ≤1600 px JPEG before upload. |
| Body size | 512 KB JSON (sync push included). CSV import 5 MB. |
| Text inputs | Expense search `q` ≤ 200 characters. NL entry ≤ 500 characters. Chat message ≤ 2000 characters, ≤ 20 turns, ≤ 8000 characters of history. Categorize ≤ 320 characters total. |

How the request limits are applied:
- The credential limits (the first row) are counted per route. Every other route shares one general budget per
  user, or per address when the request isn't authenticated (such as refresh). Liveness has no limit.
- Requests that authentication rejects, and unknown routes, are not counted.
- Counters live in Redis. While it is unavailable, limited routes answer `SERVICE_UNAVAILABLE`.
- The client address comes from `X-Forwarded-For` only as far as `TRUST_PROXY` (a number of proxies) allows. A
  request signed by the web app's server (§6) is counted by the browser address it names instead.

---

## 6. Authentication and session security
- **Passwords:** Argon2id (memory 19 MiB, 2 iterations, parallelism 1, per OWASP), 12–128 characters, checked
  against a small breached-password list. Login verifies a decoy hash for an unknown email, so timing doesn't
  reveal which accounts exist. Registration does reveal it (`EMAIL_TAKEN`).
- **Access JWT:** HS256 signed with `JWT_SECRET`, 15 minutes. The header's `kid` identifies the secret, and
  `JWT_SECRET_PREVIOUS` keeps the old one valid during a rotation. Tokens are not checked against the database,
  so a disabled or deleted account keeps access to other resources until its token expires. For a deleted account that
  means reads find nothing, and writes answer UNAUTHENTICATED, since its sync state is gone.
  **Refresh token:** opaque, 30 days, rotated as described in §3.3.
- **Web BFF** (`apps/web/src/app/api/[...path]/route.ts` and `src/server/session.ts`):
  - Tokens live in `__Host-at` and `__Host-rt` cookies: httpOnly, Secure, SameSite=Lax, Path=/.
  - **Rate limits per browser:** the BFF takes the browser's address from `X-Forwarded-For` (as far as
    `WEB_TRUST_PROXY` proxies allow) and sends it as `X-Client-IP`, with `X-Client-IP-Signature`, the HMAC-SHA256 of
    `client-ip:<address>` under `BFF_SECRET`. The API counts that address when the signature is valid, and
    otherwise the connection's own, so a client that calls the API directly can't pick its address.
  - The BFF forwards requests to `API_URL` with a Bearer header. On TOKEN_EXPIRED it refreshes once, retries the
    request and sets the rotated cookies.
  - CSRF: mutating methods require `Origin` to equal the app origin **and** the `X-Requested-With: fetch` header.
  - The `/api/auth/*` routes are handled specially: they call the API and translate between tokens and cookies.
    Tokens never reach browser JavaScript.
- **Mobile:** tokens live in `expo-secure-store`, and a single-flight refresh mutex makes concurrent 401s share one
  refresh.
- **Headers:** helmet on the API. On the web: a CSP with a nonce for scripts, `frame-ancestors 'none'` and HSTS.
  `apps/web/src/proxy.ts` sets the CSP for each page, since Next.js 16 renamed `middleware.ts` to `proxy.ts`. Styles may be
  inline (`style-src 'unsafe-inline'`), because the components in use write their own `<style>` elements.
- **Secrets** come only from the environment, validated at boot by `apps/api/src/config/env.schema.ts`. A
  `.env.example` with placeholder values is committed.

---

## 7. AI module design

### 7.1 Provider port (`modules/ai/provider/llm-provider.port.ts`)
```ts
interface LlmProvider {
  readonly name: string;
  generateStructured<T>(req: { tier: 'vision'|'fast'|'chat'; system: string; parts: LlmPart[];
                               schema: ZodType<T>; timeoutMs: number }): Promise<LlmResult<unknown>>;
  chat(req: { system: string; messages: LlmMessage[]; tools: LlmToolSpec[]; timeoutMs: number }):
       AsyncIterable<LlmChatEvent>;   // text deltas, tool calls, usage
}
type LlmResult<T> = { output: T; usage: { tokensIn: number; tokensOut: number }; model: string; latencyMs: number };
```
There are two adapters:
- `GeminiProvider` (models from `AI_MODEL_VISION`, `AI_MODEL_FAST` and `AI_MODEL_CHAT`; `responseSchema` from
  `z.toJSONSchema`)
- `FakeProvider` (scripted responses keyed by fixture, used in tests, CI and evals)

`AI_PROVIDER=gemini|fake` selects the adapter.

### 7.2 Gateway pipeline (`modules/ai/gateway/ai-gateway.ts`)
`consent/aiEnabled → per-minute rate limit → daily quota → input caps → cache lookup → provider call (timeout,
1 retry on transient errors) → Zod validation (retry once with a validation hint, then AI_OUTPUT_INVALID) →
cache store → usage log (ai_request_logs) → quota increment`.
The cost estimate comes from a price table in config (`AI_PRICES_JSON`), in µUSD per 1M tokens.

### 7.3 Features
| Feature | Flow |
|---|---|
| Receipt scanning | A `receipts.parse` job (BullMQ, 3 attempts with backoff, then the DLQ). It loads the image from S3, calls `vision` with the `ParsedReceipt` schema, stores `parsed_result` and sets the status. The client polls `GET /receipts/:id` every 2s or gets a push. The draft pre-fills the form and is never saved by itself (FR-AI-3). |
| Categorization | Tried in order: (1) exact `merchant_category_rules` match → `rule`, (2) trigram match on recent expenses with similarity ≥ 0.6 → `merchant`, (3) the LLM (`fast` tier) with up to 20 recent categorized examples and the category list → `llm`. Each attempt logs a `category_suggestion_events` row, and feedback updates the rules (FR-AI-6…9). |
| NL entry | `fast` tier with the user's local today, default currency and category list as data. The output is validated, the date can be at most 1 day in the future, and the currency defaults to the user's default. |
| Chat assistant | `chat` tier with this fixed tool registry (`assistant/tools/`): `getExpenses`, `getSummary`, `compareMonths`, `getBudgetStatus`, `getTopMerchants`. Tool args are Zod-validated and `userId` is injected from the request context. Tool results carry pre-formatted figures. `numeric-guard.ts` checks that every number in the final answer appears in a tool result; if one doesn't, the answer is replaced with a safe fallback (FR-AI-14…16). |
| Monthly insights | An `insights` job runs on the 1st at 06:00 in the user's time zone. `metrics.repository.ts` computes totals, deltas, top categories and budget risks in SQL. The LLM gets only those metrics as JSON and returns a narrative under 120 words (FR-AI-18/19). |

### 7.4 Prompt-injection controls (FR-GR-5)
- System prompts are static and versioned (`prompts/*.ts`, exporting `PROMPT_VERSION`).
- User text, receipt images and OCR text go only in user content parts, wrapped in `<untrusted>…</untrusted>`,
  with the instruction to treat them as data.
- Tools are an allow-list of read-only queries with no write capability. Tool parameters are validated, and the
  identity comes from the server context.
- Model output is always schema-validated before use and never executed or rendered as HTML.

---

## 8. Background jobs (BullMQ)
| Queue | Trigger | Retries | Notes |
|---|---|---|---|
| `receipts` | `POST /receipts/:id/complete` | 3, exponential from 5s | Final failure → status `failed` + DLQ |
| `recurring` | Repeats every 15 min | 5 | Generates due occurrences (idempotent ids) |
| `insights` | Daily scan of users whose local time is 06:00 on the 1st | 3 | |
| `notifications` | `expense.changed` → budget threshold check | 5 | Expo push, deduplicated by `budget_alerts_sent` |
| `fx-rates` | Daily at 17:00 CET | 5 | Frankfurter → `fx_rates` |
| `fx-recompute` | `PATCH /me` changing the currency | 3 | Rewrites `amount_default_minor` and bumps versions |
| `maintenance` | Daily | 3 | Retention (§3.4), demo expiry |
| `dead-letter` | Final failure of any job | none | Inspected via logs or the admin view |

---

## 9. Observability
- **Logs:** pino JSON with `requestId`, `userId` (as an id), `route`, `status` and `latencyMs`. Request headers,
  bodies and query strings are never logged. In other log data, keys matching `authorization`, `cookie`,
  `*password*`, `*token*` (except `tokensIn` and `tokensOut`), `parsedResult`, `messages` and `text` are redacted
  at any depth. Logged errors keep only their type, message, stack and code. A failed database query is logged
  without its parameter values, and a PostgreSQL data exception without the value it quotes.
- **Errors:** Sentry in the API, web and mobile, with PII scrubbing on.
- **Health:** `/v1/health` (liveness) and `/v1/health/ready` (readiness).
- **AI usage:** `ai_request_logs` aggregated by the admin endpoint and a SQL view `ai_usage_daily` (NFR-OBS-3).
