# ADR-0004: expo-sqlite with a custom outbox and delta sync

- **Status:** Accepted
- **Date:** 2026-11-28
- **Related:** requirements.md §2.1 (paradigm 3), §12 (open question: WatermelonDB vs expo-sqlite), FR-SYNC-1…6, FR-EXP-3, FR-EXP-10, NFR-PERF-2; ADR-0002, ADR-0005; ARCHITECTURE.md §3.6, §4

## Context
The mobile client must:
- create, edit and delete expenses offline (FR-SYNC-1)
- queue changes and sync them automatically (FR-SYNC-2)
- send idempotent writes (FR-SYNC-4)
- resolve conflicts under a documented policy (FR-SYNC-5)
- show per-row sync status (FR-SYNC-6)
- save locally in under 100 ms (NFR-PERF-2)

Quick-add also needs categories and tags available offline, and users should be able to create them offline too.

The SRS asks whether to use WatermelonDB or plain expo-sqlite with a custom sync layer. The sync design is also
a central portfolio piece, so it should be explicit and testable.

## Decision
We will use **expo-sqlite with Drizzle (ADR-0002) and a custom sync engine**:
- **Offline-writable entities:** expenses, categories and tags. Budgets, reports and AI are online-only, with a
  read cache.
- **Ids:** client-generated UUIDv7 for every syncable entity.
- **Local writes:** each write updates the row (`sync_status='pending'`) and appends an `outbox` op
  (`opId`, `entity`, `op`, `baseVersion`, `changedFields`, `payload`) in **one SQLite transaction**.
- **Sync cycle:** push first, then pull.
  - Push sends `POST /v1/sync/push` with up to 100 ops in order.
  - Pull calls `GET /v1/sync/pull?cursor` repeatedly until `hasMore=false`.
  - Triggers: network regained, app foreground, `expo-background-task`, a debounce after local writes, and
    manual retry.
- **Conflict policy:** field-level merge, where the write processed last wins on fields both sides changed, the
  overwritten values are reported back, and a delete beats a concurrent edit. Detailed in ARCHITECTURE.md §4.2.
- **Local precedence:** a pulled row whose local copy still has pending ops keeps the local values for those
  fields until they're pushed.
- **Failures:** transient errors back off exponentially (2s → 5 min, with jitter). A `rejected` op marks the row
  `failed` and the UI offers a retry.
- **Expired cursor:** `410 SYNC_CURSOR_EXPIRED` triggers a full resync that keeps pending local rows.

## Alternatives considered
| Option | Why not chosen |
|---|---|
| WatermelonDB | Mature sync primitives and lazy loading, but it imposes its own model layer and sync protocol shape on the API, needs native config with Expo, and hides the conflict logic we're required to document and test. |
| A third-party sync service (PowerSync, ElectricSQL, Replicache) | Extra infrastructure and cost, and it outsources the part of the system the portfolio is meant to show. |
| Online-only mobile with a request retry queue | Fails FR-SYNC-1 (local persistence and offline edits) and the under-100 ms save target. |

## Consequences
**Positive**
- Full control over, and tests for, idempotency, merging and failure paths (the mitigation for the sync risk in §8).
- One ORM across tiers, and reactive UI through `useLiveQuery`.
- The sync contract is plain REST in `@expenses/shared`, so it's easy to inspect and document.

**Negative / trade-offs**
- More code to own: outbox, engine, apply-remote and full resync. Bugs here can lose or duplicate data, so test
  coverage must be high.
- Background execution on iOS and Android is opportunistic, so sync relies mostly on foreground triggers.
- Large first syncs are paged (500 rows per pull) and may take a few round-trips.

**Follow-ups**
- PLAN.md 5.1–5.6. In particular, the table-driven `merge-policy.spec.ts` and the two-device acceptance test
  (`apps/api/test/acceptance/offline-sync.int-spec.ts`).
