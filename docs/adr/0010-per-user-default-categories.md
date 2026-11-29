# ADR-0010: Copy default categories into each user's account

- **Status:** Accepted
- **Date:** 2026-11-28
- **Related:** FR-CAT-1, FR-ADM-1, NFR-SEC-2, FR-SYNC-1; requirements.md §6.1 (`Category.userId` nullable for defaults); ADR-0004, ADR-0005

## Context
The system provides default categories and lets users create, rename, archive and colour categories (FR-CAT-1).
§6.1 sketches defaults as global rows with `userId = NULL`. That model raises questions the SRS doesn't answer:

- If a user renames or archives a global default, where is that stored? Overrides would need a second table and
  merge logic in every read.
- Global rows aren't user-scoped. Every query becomes `user_id = $1 OR user_id IS NULL`, which complicates the
  cross-user access guarantees and their automated tests (NFR-SEC-2).
- Offline sync (ADR-0004) versions rows per user (ADR-0005). An admin edit to a global row has no per-user
  version, so clients would never pull the change.

## Decision
We will **copy the defaults into every user's account** when they register:
- **Templates:** admins manage `default_categories(key, name, color, icon, sort_order)` (FR-ADM-1).
- **Copying:** a `user.registered` event listener (`categories/listeners/copy-defaults.listener.ts`) inserts one
  `categories` row per template for the new user. Each row gets a fresh UUIDv7, `default_key` set to the
  template key, and a version from `bumpVersion`.
- **After the copy,** these are ordinary user-owned categories: renamable, archivable and synced like any custom
  category. `default_key` is kept for analytics and future migrations, not for behaviour.
- **Admin changes** to `default_categories` affect **new users only**. Changing existing users would need an
  explicit, versioned migration job, decided case by case.
- **Schema deviation:** `categories.user_id` is therefore `NOT NULL`, which departs from §6.1.

## Alternatives considered
| Option | Why not chosen |
|---|---|
| Global default rows (`user_id NULL`) plus a per-user override table | Every read merges two sources, scoping is weaker, and admin edits don't flow through per-user sync versions. |
| Global defaults that users can't rename or archive | Violates FR-CAT-1. |
| Lazy copy on first use or edit | Two code paths, plus id remapping on mobile when a global id becomes a user id. |

## Consequences
**Positive**
- One uniform rule: every category row belongs to exactly one user. Queries, cross-user tests and sync are all
  simple.
- Users fully own their category list from day one.

**Negative / trade-offs**
- About 10–15 rows per user (negligible), and the rows are duplicated across users.
- Improving the defaults later doesn't reach existing users automatically.
- The demo seed and registration both depend on the copy listener, so it must be idempotent: guarded by
  `(user_id, default_key)` with a unique partial index.

**Follow-ups**
- PLAN.md 1.6: the `default_categories` seed. PLAN.md 1.8: the copy listener plus a test that a new user gets
  the defaults exactly once.
- Update requirements.md §6.1 (Category) to note `userId` is required and `defaultKey` was added, when the SRS
  is next revised.
