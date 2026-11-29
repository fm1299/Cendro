# ADR-0001: Modular monolith for the API

- **Status:** Accepted
- **Date:** 2026-11-28
- **Related:** requirements.md §2.1 (paradigms 1, 2, 5), §2.5, §8 (scope risk); ARCHITECTURE.md §1, §2

## Context
The system has a web client, a mobile client and one API that is the single source of truth. The API covers
several distinct concerns: auth, expenses, categories, budgets, reports, AI, files and sync. It is built by one
developer and has to run on free or low-cost hosting tiers (§2.5).

The project is also a portfolio piece, so the architecture should show clear boundaries without the operational
cost of a distributed system. Several features cross concerns. Expense writes affect budget alerts,
categorization learning and sync versions, and AI tools read from expenses, budgets and reports.

## Decision
We will build **one deployable NestJS application** divided into bounded modules under
`apps/api/src/modules/*`.

- **Public surface:** each module exposes only what its `index.ts` exports (a service interface and event types).
- **Layering inside a module:** controller → service → pure `domain/` functions and repository → `infra/db`.
- **Side effects across modules** go through in-process domain events (`@nestjs/event-emitter`), not direct calls
  into another module's internals.
- **Table ownership:** each table has one owning module, the only one that writes to it (ARCHITECTURE.md §3.2).
  Read-only cross-module queries are allowed for `reports` and the AI assistant tools.
- **Enforcement:** boundaries are checked in CI by `dependency-cruiser` (`pnpm deps:check`), using the rules in
  ARCHITECTURE.md §2.
- **Processes:** the same codebase has two entrypoints, `main.ts` (HTTP) and `worker.ts` (BullMQ). On free
  tiers, `RUN_WORKERS=true` runs both in one process.
- **Repository layout:** apps and shared code live in a pnpm + Turborepo monorepo (`apps/web`, `apps/mobile`,
  `apps/api`, `packages/shared`, `packages/api-client`, `packages/config`).

## Alternatives considered
| Option | Why not chosen |
|---|---|
| Microservices (separate AI, sync and core services) | Network hops, distributed transactions and several deployments to run, with no scaling need to justify them. Over budget on free tiers and too much for one developer. |
| Unstructured monolith (feature folders, free imports) | Fastest to start, but boundaries decay quickly. It shows no architectural discipline, which is a stated portfolio goal. |
| Serverless functions per endpoint | Cold starts conflict with the p95 < 300 ms target (NFR-PERF-1), long-running jobs (receipt parsing, recurring generation) fit poorly, and local Docker parity (NFR-PORT-1) is harder. |

## Consequences
**Positive**
- A single deployment, a single database transaction scope and simple local development (`docker compose`).
- Module boundaries are explicit and machine-checked, so a module could be extracted later if needed.
- Domain logic in `domain/` is pure and quick to unit-test, which helps reach the 70% coverage target
  (NFR-MAINT-3).

**Negative / trade-offs**
- All modules scale together. That's acceptable at portfolio scale.
- In-process events are lost if the process crashes between commit and handling. Anything that must not be lost
  (alerts, AI jobs) gets queued to BullMQ, and handlers must be idempotent.
- Keeping `dependency-cruiser` rules and module `index.ts` files in shape takes ongoing discipline.

**Follow-ups**
- PLAN.md 1.11: write `.dependency-cruiser.cjs` and add `deps:check` to CI.
- PLAN.md 1.8: define the domain event catalogue in `packages/shared/src/events.ts`.
