# ADR-0007: Snapshot the FX rate and converted amount on each expense

- **Status:** Accepted
- **Date:** 2026-11-28
- **Related:** FR-CUR-1, FR-CUR-2, FR-CUR-3, FR-BUD-1/2, FR-REP-1…4, requirements.md §2.5 (no floating-point money); ARCHITECTURE.md §3.3 (`expenses`, `fx_rates`)

## Context
Every user has a default currency (FR-CUR-1), and expenses may be recorded in any ISO 4217 currency (FR-CUR-2,
*should*). Budgets, monthly totals, trends and AI insights each need **a single number**. Converting at report
time (FR-CUR-3, *could*) would make historical totals shift whenever rates are corrected, and would put
conversion logic inside every aggregate query.

Money must be integers in minor units, never floats (§2.5), and currencies have different exponents (JPY 0,
EUR 2, KWD 3).

## Decision
Each expense will store **both its original amount and a converted snapshot**:
- **Columns:** `amount_minor` + `currency` hold what was paid. `amount_default_minor` + `default_currency` hold
  the conversion at write time. `fx_rate numeric(20,10)` and `fx_source` (`identity | table | manual`) record how
  it was converted.
- **Rate resolution order:**
  1. identity (1) when the currency equals the user's default
  2. a rate the client supplied (`manual`)
  3. the most recent `fx_rates` row on or before `occurred_on` (`table`; filled daily from Frankfurter/ECB,
     with cross rates through EUR)
  4. otherwise `422 FX_RATE_UNAVAILABLE`
- **Arithmetic:** conversion is `@expenses/shared/money/convert.ts`, using BigInt fixed-point at scale 10^10 with
  half-even rounding and exponent adjustment. No floats are used anywhere, and rates travel as decimal strings in
  the API.
- **What uses which amount:** all aggregates (reports, budgets, insights, AI tools) use `amount_default_minor`
  only. Budgets are always in the user's default currency.
- **Changing the default currency** queues `fx-recompute`, which rewrites the snapshots from the rate table (and
  bumps versions so clients resync). Manual rates are kept only where the currency pair still applies.
- **Before PLAN.md 6.5 ships,** only `identity` and `manual` are available.

## Alternatives considered
| Option | Why not chosen |
|---|---|
| Convert at query time from a dated rate table | Totals change when rates are back-filled or corrected, every aggregate needs a join, and reproducing the numbers the AI narrated becomes harder. |
| Per-currency totals with no conversion | Budgets and "total spent" lose meaning for travellers. Charts get complicated. |
| Default currency only in v1 | Drops FR-CUR-2, a *should* requirement that's cheap to support with this design. |
| Floats or `numeric` money in JS | Forbidden by §2.5, and a source of rounding bugs. |

## Consequences
**Positive**
- Historical figures are stable and auditable, because the rate used is on the row.
- Aggregates are simple `SUM(amount_default_minor)` queries that are fast and index-friendly.
- Exact integer arithmetic shared by API, web and mobile previews.

**Negative / trade-offs**
- Slight storage duplication (two amounts per row).
- An offline expense in a foreign currency gets its table rate at sync time, so the client's preview may differ
  slightly from the server value. The server value is authoritative and comes back in the sync result.
- A default-currency change is an asynchronous bulk rewrite, during which reports may be briefly stale.

**Follow-ups**
- PLAN.md 1.2: the `convert.ts` property tests. PLAN.md 1.9: identity and manual paths.
  PLAN.md 6.5: the rate table, daily fetch and recompute job.
