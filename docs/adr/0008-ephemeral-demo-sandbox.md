# ADR-0008: Ephemeral per-visitor demo sandboxes

- **Status:** Accepted
- **Date:** 2026-11-28
- **Related:** FR-AUTH-8, requirements.md §2.3 (Demo user), §8 (free-tier and LLM cost risks), FR-GR-2

## Context
Portfolio reviewers need to try the product without registering. FR-AUTH-8 asks for "a seeded demo account that
cannot alter shared demo data", while §2.3 calls the demo user "read-mostly".

One shared read-only login would protect the data, but reviewers couldn't try the flows that make the project
interesting: adding expenses, scanning receipts, categorization and chat. A shared writable login would let one
visitor vandalize what the next one sees, and it would share one AI quota.

## Decision
Every **"Try the demo"** click (`POST /v1/auth/demo`) creates a **fresh, isolated sandbox user**:
- **Seed:** the user (`is_demo = true`, `demo_expires_at = now() + 24h`) is seeded from `demo-seed.ts` with about
  3 months of realistic expenses, categories, tags, budgets and recurring rules. The shared seed is code, not
  database rows, so no visitor can alter it.
- **Full access:** the sandbox is a normal account with every feature, including writes and AI. Isolation comes
  from the usual per-user scoping (NFR-SEC-2).
- **Restrictions:** `DELETE /me`, raising quotas and changing the email return `403 DEMO_RESTRICTED`. The AI
  quota is 20 requests per day, and creating sandboxes is rate-limited (5/min and 30/h per IP).
- **Cleanup:** the `maintenance` job deletes expired sandboxes (cascade) and their S3 objects.
- **Demo AI:** demo users skip the consent dialog and are shown a banner that AI calls go to Google Gemini. Demo
  data is synthetic, so no personal data is sent.

## Alternatives considered
| Option | Why not chosen |
|---|---|
| Shared read-only demo user (writes → 403) | Safe but static, and reviewers can't see the core flows or the AI features. |
| Shared writable user reset nightly | Visitors see each other's changes and could leave offensive content, and one AI quota is shared by everyone. |
| No demo, only video and screenshots | Lower credibility, and §10 acceptance asks for a live demo. |

## Consequences
**Positive**
- Reviewers get the full product with zero setup, and the "shared" data can't be altered by construction.
- No special-case authorization code: demo users go through the same scoped paths, which also exercises them.

**Negative / trade-offs**
- Each click inserts a few hundred rows, so the free-tier database size must be watched. The 24h expiry and IP
  rate limits bound growth.
- AI cost scales with the number of demo users, kept in check by per-sandbox quotas and caching. If abused,
  the fallback is to disable live AI for demo users and serve cached results.

**Follow-ups**
- PLAN.md 7.1: `demo.service.ts`, `demo-seed.ts`, the "Try the demo" button, and an isolation integration test.
- PLAN.md 7.2: sandbox expiry in the maintenance job.
