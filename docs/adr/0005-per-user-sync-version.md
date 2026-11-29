# ADR-0005: A per-user monotonic version counter as the sync cursor

- **Status:** Accepted
- **Date:** 2026-11-28
- **Related:** FR-SYNC-3, FR-SYNC-5, requirements.md §6.2 ("monotonically increasing version"), §6.2 retention; ADR-0004; ARCHITECTURE.md §3.3 (`user_sync_state`), §4.3

## Context
The delta-sync endpoint returns changes "since a given cursor or timestamp" (FR-SYNC-3), and expenses carry a
monotonically increasing version (§6.2). The obvious cursors are unsafe:

- **`updated_at` timestamps:** clock precision, ties, and transactions that commit after a later timestamp has
  already been read can all make a client skip a row for good.
- **A global Postgres sequence:** values are handed out when they're requested, not when the transaction
  commits. If transaction A takes version 10 and commits after transaction B commits version 11, a client that
  pulls between the two commits advances its cursor to 11 and **never sees version 10**.

Soft-deleted rows are purged after 30 days (§6.2), so a client that has been offline longer than that would miss
deletions without some signal.

## Decision
We will keep a **per-user counter** in `user_sync_state(user_id PK, last_version, purged_through_version)`:
- **Allocation:** every write to a syncable row (expenses, categories, tags) calls `bumpVersion(tx, userId)`
  (`apps/api/src/infra/db/sync-version.ts`). It runs
  `UPDATE user_sync_state SET last_version = last_version + 1 WHERE user_id = $1 RETURNING last_version`
  **inside the same transaction** and writes that value to the row's `version`.
- **Ordering:** the row lock serializes each user's writes, so for a given user commit order equals version
  order. A cursor of `version > N` can't skip a committed row.
- **Field versions:** each row also stores `field_versions` (`{field: version}`), which drives the field-level
  merge in ADR-0004.
- **Purging:** the retention job records the highest purged tombstone version in `purged_through_version`. A pull
  with `0 < cursor < purged_through_version` returns `410 SYNC_CURSOR_EXPIRED`, and the client runs a full resync.
- **Delete-and-recreate:** a row is never physically deleted and re-inserted under the same id inside the
  retention window.

## Alternatives considered
| Option | Why not chosen |
|---|---|
| `updated_at` timestamp cursor | Ties and commit-order skew can lose rows silently. Clock-dependent. |
| A global `bigserial` / sequence | Out-of-order commits create gaps a client can skip past, as described above. |
| Postgres logical replication / `xmin` / commit timestamps | Powerful but tied to the platform, harder to run on managed free tiers and hard to explain. |
| `pg_advisory_xact_lock(hash(user_id))` plus a global sequence | Also serializes per user, but leaves sparse global numbers and a lock that's easy to forget. The counter row makes serialization and allocation a single statement. |

## Consequences
**Positive**
- The cursor is simple and provably gap-safe: one integer per user, which is easy to test (50 concurrent writes
  yield versions 1–50).
- Versions double as optimistic-concurrency tokens (`expectedVersion`) for web edits.
- Purging stays safe because of the explicit expired-cursor signal.

**Negative / trade-offs**
- Each user's writes are serialized. That's fine for a personal tracker (a handful of writes per second at most),
  but bulk jobs (CSV import, FX recompute) must batch inside a few transactions instead of one per row.
- Every syncable write path must call `bumpVersion`. A missed call is a silent sync bug, so a shared repository
  helper and integration tests enforce it.

**Follow-ups**
- PLAN.md 1.6: `sync-version.ts` and a concurrency integration test.
- PLAN.md 5.1: pull pagination by version and the 410 behaviour. PLAN.md 7.2: advancing `purged_through_version`.
