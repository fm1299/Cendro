# ADR-0003: Google Gemini behind a provider-agnostic LLM port

- **Status:** Accepted
- **Date:** 2026-11-28
- **Related:** requirements.md §2.5, §12 (open question: LLM provider), FR-AI-1…21, FR-GR-1…8, NFR-PRIV-2, NFR-REL-4; ARCHITECTURE.md §7

## Context
The AI features need a provider that offers vision (receipts), structured output (receipts, categorization, NL
entry), function calling (the chat assistant) and streaming. The SRS requires every LLM call to go through a
provider-agnostic interface that can be mocked (FR-GR-1). It also requires quotas, caps, usage and cost logging,
caching and untrusted-input handling (FR-GR-2…7), and a budget that suits free or low-cost tiers (§2.5).

Cost matters because the demo is public. The provider question was left open in §12.

## Decision
We will use **Google Gemini** (`@google/genai`) as the first and default provider, hidden behind a port:

- **Port:** `modules/ai/provider/llm-provider.port.ts` defines `LlmProvider` with `generateStructured()` and a
  streaming `chat()` with tools.
- **Adapters:**
  - `GeminiProvider` turns Zod schemas into `responseSchema` with `z.toJSONSchema()`.
  - `FakeProvider` returns scripted fixtures and is used in unit, integration and CI eval runs.
- **Selection:** `AI_PROVIDER=gemini|fake`. Models are chosen per *tier* from environment variables
  (`AI_MODEL_VISION`, `AI_MODEL_FAST`, `AI_MODEL_CHAT`), so model upgrades are configuration, not code.
- **Isolation:** `@google/genai` may be imported only under `modules/ai/provider/**` (a dependency-cruiser rule).
- **Gateway:** every feature calls `AiGateway`, never the provider directly. The gateway applies consent, rate
  limits, quotas, input caps, caching, Zod validation with one retry, timeouts and usage/cost logging, in that
  fixed order.
- **Privacy:** the AI consent dialog must name Google as the processor. While the free tier is used, it must also
  say that the **Gemini API free tier may use submitted content to improve Google's products**. Production use
  with real users should move to the paid tier, where that clause doesn't apply. Only the minimum data is sent
  (NFR-PRIV-2): no user ids, emails or full history.

## Alternatives considered
| Option | Why not chosen |
|---|---|
| Anthropic Claude | Strong at structured output and tool use, but there's no free tier to absorb public-demo traffic. It stays a candidate second adapter. |
| OpenAI | Capable, but no meaningful free tier either. Also a candidate second adapter. |
| An abstraction library (LangChain, Vercel AI SDK) as the port | Adds a large dependency surface and its own abstractions. We need only two operations, so a small owned port is easier to test and to explain. |
| Self-hosted models | Out of scope (§11) and incompatible with free hosting. |

## Consequences
**Positive**
- A generous free tier keeps the public demo affordable, and Flash-tier latency suits receipt parsing within 15s
  (NFR-PERF-3).
- All AI behaviour is testable offline with `FakeProvider`, so CI needs no API key.
- Switching or adding providers means writing one adapter and running the eval suite.

**Negative / trade-offs**
- The free tier's data-use terms are a privacy cost that must be disclosed and are unsuitable for real personal
  data at scale.
- Free-tier rate limits can throttle demos. The gateway's quota and graceful degradation (NFR-REL-4) must handle
  this cleanly.
- Gemini's `responseSchema` supports only a subset of JSON Schema, so shared schemas used for AI output must stay
  simple. Server-side Zod validation is still the authority.

**Follow-ups**
- PLAN.md 4.2: port, Fake and Gemini adapters. 4.3: gateway. 4.6: eval suite with a live run.
- PLAN.md 4.7: consent copy that names the provider and its data terms.
- Revisit when moving off the free tier: record that move in a new ADR.
