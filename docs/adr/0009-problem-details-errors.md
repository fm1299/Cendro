# ADR-0009: RFC 9457 problem details with a shared error-code catalogue

- **Status:** Accepted
- **Date:** 2026-11-28
- **Related:** requirements.md §4.2 (consistent error format, machine-readable codes, field-level errors), NFR-USA-3, NFR-SEC-2, NFR-PRIV-3; ARCHITECTURE.md §5.4

## Context
The API must return a consistent error format with machine-readable codes and field-level validation errors
(§4.2). Three clients (web, mobile, the BFF proxy) need to branch on errors reliably: refresh on an expired
token, show a conflict UI, retry after a rate limit, or degrade AI features. They also need to show messages that
are actionable and non-technical (NFR-USA-3). Error responses must not leak internals (stack traces, SQL) or
whether another user's resource exists.

## Decision
- **Format:** every error response is RFC 9457 `application/problem+json` with the standard fields (`type`,
  `title`, `status`, `detail`) plus three extensions:
  - `code`: a stable `SCREAMING_SNAKE` identifier
  - `requestId`
  - `errors[]`: `{ path, code, message }`, used for validation failures
  - `details`: code-specific data, for example `current` on `VERSION_CONFLICT`
- **Catalogue:** the full set of codes and their HTTP statuses lives in **one place**,
  `packages/shared/src/errors/codes.ts`. Adding a code is a contract change.
- **Throwing:** services throw `AppError(code, …)`. A global `ProblemDetailsFilter` maps `AppError`, `ZodError`
  (→ `VALIDATION_FAILED` 422), throttler errors (→ `RATE_LIMITED` 429 + `Retry-After`), body-parser errors and
  unknown exceptions (→ `INTERNAL` 500 with a generic detail; the stack is logged and never returned).
- **Ownership:** another user's resource returns **404 `NOT_FOUND`**, never 403, so its existence isn't leaked.
- **Client display:** clients show **localized text keyed by `code`** (`errors.<CODE>` in i18n files). They never
  display `detail` verbatim, though they may use `errors[].path` to highlight fields.
- **Typed errors in clients:** `@expenses/api-client` turns problem responses into a typed `ApiError`.

## Alternatives considered
| Option | Why not chosen |
|---|---|
| NestJS default `{ statusCode, message, error }` | No stable machine codes, `message` is free text (sometimes an array), and there's no field-error structure. |
| A custom envelope (`{ success, data, error }`) on every response | Non-standard, duplicates HTTP status semantics and bloats successful responses. |
| GraphQL-style errors | Not applicable to a REST/OpenAPI API. |

## Consequences
**Positive**
- Clients branch on `code`, not on parsing messages. Translations and UX copy evolve without API changes.
- It's a standard format, so the OpenAPI document and tooling describe it naturally.
- Security posture is consistent: no stack traces, no existence leaks, and request ids for support.

**Negative / trade-offs**
- The code catalogue must be maintained in step across the API, the clients and the i18n files. A unit test
  checks that every code has an `errors.<CODE>` message in `apps/web/messages/en.json` and
  `apps/mobile/src/locales/en.json`.
- Returning 404 for forbidden resources makes some debugging slightly harder. Logs record the real reason with
  the request id.

**Follow-ups**
- PLAN.md 1.3: `codes.ts` and `problem.ts`. PLAN.md 1.5: `ProblemDetailsFilter` and its tests.
- PLAN.md 2.1: `ApiError` in the client. PLAN.md 2.2: the code → i18n message map and the completeness test.
