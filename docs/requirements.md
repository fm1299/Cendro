Software Requirements Specification 

# Software Requirements Specification 

**Project:** Multi-Client Expense Tracker with AI Features **Version:** 1.0 (Draft) **Author:** Fabrizio **Date:** November 22, 2026 

## 1. Introduction 

### 1.1 Purpose 

This document specifies the functional and non-functional requirements for a personal expense tracker delivered as a web application and a mobile application, backed by a single API and enhanced with AI-assisted features. It is the reference for design, implementation, and testing. 

### 1.2 Scope 

The system lets users record, categorize, and analyze personal expenses. It consists of: 

- A **web client** (Next.js) for full management and reporting. 

- A **mobile client** (React Native with Expo) optimized for fast entry, receipt capture, and offline use. 

- An **API** (NestJS) that is the single source of truth. 

- An **AI module** providing receipt scanning, smart categorization, natural-language entry, conversational queries, and monthly insights. 

The project has a dual goal: to be a genuinely usable product and to serve as a portfolio piece demonstrating architecture, quality practices, and responsible AI integration. 

### 1.3 Definitions and acronyms 

|Term|Meaning|
|---|---|
|SRS|Software Requirements Specification|
|API|Application Programming Interface|
|LLM|Large Language Model|
|RBAC|Role-Based Access Control|
|JWT|JSON Web Token|



Page 1 of 17 

Software Requirements Specification 

|Term|Meaning|
|---|---|
|Minor units|Smallest currency unit (e.g., cents) stored as<br>integers|
|Idempotent|Repeating the same request yields the same result<br>without duplicates|
|BFF|Backend for Frontend|
|CI/CD|Continuous Integration / Continuous Delivery|



### 1.4 Intended audience 

The developer (implementation), reviewers and recruiters (portfolio evaluation), and any future contributors. 

### 1.5 References 

- OpenAPI 3.x specification 

- OWASP Application Security Verification Standard (ASVS) WCAG 2.2 accessibility guidelines 

## 2. Overall Description 

### 2.1 Product perspective 

The product is a new, self-contained system. It follows these architectural paradigms: 

1. **API-first with a shared contract.** Request and response schemas live in a shared package (Zod) and are consumed by the API, web, and mobile clients. 

2. **Modular monolith.** A single deployable NestJS application divided into bounded modules ( `auth` , `expenses` , `categories` , `budgets` , `reports` , `ai` , `files` ). 

3. **Offline-first mobile.** The mobile client writes locally first and synchronizes in the background using client-generated identifiers. 

4. **Human-in-the-loop AI.** AI proposes; the user confirms before anything is saved. 

5. **Monorepo.** `apps/web` , `apps/mobile` , `apps/api` , `packages/shared` . 

Page 2 of 17 

Software Requirements Specification 

### 2.2 Product functions (summary) 

- Account registration, login, and session management 

- Expense create, read, update, delete, with categories, tags, and notes 

- Budgets per category with alerts 

- Reports, charts, and CSV export 

- Recurring expenses 

- Receipt image upload and AI parsing 

- AI categorization suggestions and natural-language entry 

- AI chat over the user's own data and generated monthly insights 

- Offline capture and synchronization on mobile 

### 2.3 User classes 

|User class|Description|
|---|---|
|End user|Tracks personal expenses on web and mobile|
|Demo user|Read-mostly seeded account for portfolio<br>reviewers|
|Administrator|Manages users, default categories, and AI usage<br>limits|



### 2.4 Operating environment 

- **Web:** current versions of Chrome, Firefox, Safari, and Edge. 

- **Mobile:** iOS and Android via Expo (current and previous major OS versions). 

- **Server:** Node.js LTS in a Docker container; PostgreSQL; Redis. 

### 2.5 Design and implementation constraints 

- TypeScript is used across all applications. 

- Monetary amounts are stored as integers in minor units plus an ISO 4217 currency code. Floating-point money is prohibited. 

- All AI calls go through a provider-agnostic interface in the `ai` module. 

- Numeric calculations (totals, comparisons) are performed in code or SQL, never by the LLM. 

Page 3 of 17 

Software Requirements Specification 

The project must be deployable on free or low-cost hosting tiers. 

### 2.6 Assumptions and dependencies 

- Users have internet access at least intermittently. 

- An LLM provider with vision and structured-output support is available through an API key. 

- Third-party services: object storage (S3-compatible), email delivery, push notifications, and an LLM provider. 

## 3. System Features and Functional Requirements 

Priority: **M** = must have, **S** = should have, **C** = could have. 

### 3.1 Authentication and account management 

|ID|Requirement|Priority|
|---|---|---|
|FR-AUTH-1|The system shall allow registration with email and<br>password.|M|
|FR-AUTH-2|The system shall authenticate users and issue<br>short-lived access tokens and rotating refresh<br>tokens.|M|
|FR-AUTH-3|The web client shall store session credentials in<br>httpOnly, secure cookies.|M|
|FR-AUTH-4|The mobile client shall store tokens in the platform<br>secure storage.|M|
|FR-AUTH-5|The system shall support password reset by email.|S|
|FR-AUTH-6|The system shall support social login (e.g., Google).|C|
|FR-AUTH-7|The system shall allow users to delete their<br>account and all associated data.|M|
|FR-AUTH-8|The system shall provide a seeded demo account<br>that cannot alter shared demo data.|S|



Page 4 of 17 

Software Requirements Specification 

### 3.2 Expense management 

|ID|Requirement|Priority|
|---|---|---|
|FR-EXP-1|Users shall create expenses with amount,<br>currency, date, category, merchant, and optional<br>note and tags.|M|
|FR-EXP-2|Users shall edit and delete their own expenses.|M|
|FR-EXP-3|Each expense shall have a client-generated UUID<br>so creation requests are idempotent.|M|
|FR-EXP-4|Users shall list expenses with pagination, sorting,<br>and filters (date range, category, amount range,<br>merchant, tag).|M|
|FR-EXP-5|Users shall search expenses by free text over<br>merchant and notes.|S|
|FR-EXP-6|Users shall attach one or more receipt images to an<br>expense.|S|
|FR-EXP-7|Users shall define recurring expenses (daily,<br>weekly, monthly, yearly) that generate entries<br>automatically.|S|
|FR-EXP-8|Users shall import expenses from CSV.|C|
|FR-EXP-9|Users shall export filtered expenses to CSV.|M|
|FR-EXP-10|Deletions shall be soft deletes so they can be<br>synchronized to offline clients.|M|



### 3.3 Categories and budgets 

|ID|Requirement|Priority|
|---|---|---|
|FR-CAT-1|The system shall provide default categories and<br>allow users to create, rename, archive, and color<br>custom categories.|M|
|FR-BUD-1|Users shall set monthly budgets per category and<br>overall.|M|



Page 5 of 17 

Software Requirements Specification 

|ID|Requirement|Priority|
|---|---|---|
|FR-BUD-2|The system shall show budget progress and flag<br>categories that are near or over budget.|M|
|FR-BUD-3|The system shall send a notification when<br>spending reaches configurable thresholds (e.g.,<br>80% and 100%).|S|



### 3.4 Reports and analytics 

|ID|Requirement|Priority|
|---|---|---|
|FR-REP-1|The system shall show a monthly summary with<br>totals by category.|M|
|FR-REP-2|The system shall show spending trends over time<br>(monthly, weekly) as charts.|M|
|FR-REP-3|The system shall compare a selected period<br>against the previous period.|S|
|FR-REP-4|Aggregations shall be computed server-side using<br>database queries.|M|



### 3.5 Multi-currency 

|ID|Requirement|Priority|
|---|---|---|
|FR-CUR-1|Each user shall have a default currency.|M|
|FR-CUR-2|Expenses may be recorded in any ISO 4217<br>currency.|S|
|FR-CUR-3|Reports shall convert foreign-currency expenses<br>to the default currency using the exchange rate<br>stored with the expense or a dated rate table.|C|



Page 6 of 17 

Software Requirements Specification 

### 3.6 Offline synchronization (mobile) 

|ID|Requirement|Priority|
|---|---|---|
|FR-SYNC-1|The mobile client shall allow creating, editing, and<br>deleting expenses without connectivity, persisting<br>them in a local database.|M|
|FR-SYNC-2|The mobile client shall queue pending changes and<br>synchronize them automatically when connectivity<br>returns.|M|
|FR-SYNC-3|The API shall expose a delta-sync endpoint<br>returning changes since a given cursor or<br>timestamp.|M|
|FR-SYNC-4|Sync writes shall be idempotent, using the client-<br>generated UUID and an operation identifier.|M|
|FR-SYNC-5|Conflicts shall be resolved with a documented<br>policy (default: last-write-wins by server-assigned<br>version, with field-level merge where feasible).|M|
|FR-SYNC-6|The UI shall indicate sync status (synced, pending,<br>failed) and allow manual retry.|S|



### 3.5 AI features 

All AI features are subject to the guardrails in section 3.6. 

#### **3.5.1 Receipt scanning** 

|ID|Requirement|Priority|
|---|---|---|
|FR-AI-1|Users shall upload or capture a receipt image and<br>receive a structured result: merchant, date, total,<br>currency, tax, and line items.|M|
|FR-AI-2|Model output shall be validated against a shared<br>Zod schema; invalid output shall be retried once<br>and then reported as a failure.|M|



Page 7 of 17 

Software Requirements Specification 

|ID|Requirement|Priority|
|---|---|---|
|FR-AI-3|The result shall pre-fill the expense form for user<br>review and shall not be saved automatically.|M|
|FR-AI-4|Parsing shall run as a background job; clients shall<br>receive the result by polling or push notification.|S|
|FR-AI-5|The system shall expose a confidence indicator or<br>flag fields the model marked as uncertain.|S|



#### **3.5.2 Smart categorization** 

|ID|Requirement|Priority|
|---|---|---|
|FR-AI-6|The system shall suggest a category when the user<br>enters a merchant or description.|M|
|FR-AI-7|Suggestions shall use the user's recent<br>categorized expenses and past corrections as<br>examples.|S|
|FR-AI-8|Accepting or rejecting a suggestion shall be<br>recorded to measure accuracy.|S|
|FR-AI-9|Where a rule or exact merchant match exists, the<br>system shall use it before calling the LLM.|S|



#### **3.5.3 Natural-language entry** 

|ID|Requirement|Priority|
|---|---|---|
|FR-AI-10|Users shall type a phrase (e.g., "coffee 4.50<br>yesterday") and receive a pre-filled expense.|S|
|FR-AI-11|Relative dates shall be resolved using the user's<br>time zone.|S|
|FR-AI-12|Voice input on mobile shall convert speech to text<br>and then use the same parsing path.|C|



Page 8 of 17 

Software Requirements Specification 

#### **3.5.4 Conversational assistant** 

|ID|Requirement|Priority|
|---|---|---|
|FR-AI-13|Users shall ask questions about their spending in<br>natural language.|S|
|FR-AI-14|The assistant shall answer using typed tools (e.g.,<br>`getExpenses`,<br>`getSummary`,<br>`compareMonths`)<br>executed against the authenticated user's data<br>only.|S|
|FR-AI-15|Tool parameters shall be validated, and the user<br>identity shall be injected server-side, never<br>supplied by the model.|M|
|FR-AI-16|Numeric answers shall come from tool results, not<br>model arithmetic.|M|
|FR-AI-17|Responses shall stream to the client.|C|



#### **3.5.5 Insights and anomaly detection** 

|ID|Requirement|Priority|
|---|---|---|
|FR-AI-18|The system shall generate a monthly insight<br>summary: notable changes, top categories, and<br>budget risks.|S|
|FR-AI-19|Metrics shall be calculated in code; the LLM shall<br>only narrate the provided figures.|M|
|FR-AI-20|The system shall flag potential duplicate expenses<br>and unusually large charges using statistical rules.|C|
|FR-AI-21|The system shall detect likely subscriptions from<br>recurring patterns.|C|



Page 9 of 17 

Software Requirements Specification 

### 3.6 AI guardrails and governance 

|ID|Requirement|Priority|
|---|---|---|
|FR-GR-1|All LLM calls shall go through a provider-agnostic<br>interface that can be mocked in tests.|M|
|FR-GR-2|The system shall enforce per-user rate limits and<br>daily token or request quotas.|M|
|FR-GR-3|The system shall cap input size (image size, prompt<br>length) and reject oversized requests.|M|
|FR-GR-4|The system shall log provider, model, latency, token<br>usage, and estimated cost for each AI call, without<br>logging sensitive content by default.|M|
|FR-GR-5|User-supplied text and extracted receipt text shall<br>be treated as untrusted input and shall not be able<br>to alter system instructions or tool permissions.|M|
|FR-GR-6|Users shall be informed that AI features send data<br>to a third-party provider, and shall be able to<br>disable AI features entirely.|M|
|FR-GR-7|Identical requests may be served from cache to<br>reduce cost.|S|
|FR-GR-8|An evaluation suite with sample receipts and<br>expected outputs shall be maintained and run on<br>demand and in CI where feasible.|S|



### 3.7 Administration 

|ID|Requirement|Priority|
|---|---|---|
|FR-ADM-1|Administrators shall manage default categories.|C|
|FR-ADM-2|Administrators shall view aggregate AI usage and<br>cost.|C|
|FR-ADM-3|Administrators shall disable or rate-limit individual<br>accounts.|C|



Page 10 of 17 

Software Requirements Specification 

## 4. External Interface Requirements 

### 4.1 User interfaces 

- **Web:** responsive layout, dashboard, expense table with filters, forms, charts, settings, and an AI chat panel. 

- **Mobile:** quick-add screen as the primary entry point, camera capture for receipts, offline and sync indicators, and native navigation patterns. 

- Both clients support light and dark themes and localization-ready text. 

### 4.2 API interface 

- RESTful JSON over HTTPS, versioned ( `/v1` ). 

- Documented with OpenAPI and exposed through Swagger UI. 

- Consistent error format with machine-readable codes and field-level validation errors. Cursor-based pagination for list and sync endpoints. 

### 4.3 Software interfaces 

|Interface|Purpose|
|---|---|
|PostgreSQL|Primary data store|
|Redis|Queue backend, cache, rate limiting|
|S3-compatible storage|Receipt images (private buckets, signed URLs)|
|LLM provider API|Vision, structured output, tool use|
|Email service|Verification and password reset|
|Expo push service|Mobile notifications|



### 4.4 Communications interfaces 

All traffic uses TLS. WebSockets or server-sent events may be used for streaming chat and job status. 

Page 11 of 17 

Software Requirements Specification 

## 5. Non-Functional Requirements 

### 5.1 Performance 

- **NFR-PERF-1:** Typical API reads respond in under 300 ms at the 95th percentile with 10,000 expenses per user. 

- **NFR-PERF-2:** The mobile quick-add flow shall save locally in under 100 ms. 

- **NFR-PERF-3:** Receipt parsing shall complete within 15 seconds for 90% of images under normal load. 

- **NFR-PERF-4:** Web largest contentful paint shall be under 2.5 seconds on a typical broadband connection. 

### 5.2 Security 

- **NFR-SEC-1:** Passwords are hashed with Argon2id or bcrypt with appropriate cost. **NFR-SEC-2:** Every query is scoped to the authenticated user; cross-user access is verified by automated tests. 

- **NFR-SEC-3:** Input validation uses shared schemas on every endpoint. 

- **NFR-SEC-4:** Protection against OWASP Top 10 risks, including injection, XSS, CSRF (for cookie sessions), and broken access control. 

- **NFR-SEC-5:** Secrets are kept in environment configuration, never in source control. **NFR-SEC-6:** Receipt images are stored privately and accessed only through shortlived signed URLs. 

- **NFR-SEC-7:** Rate limiting is applied to authentication and AI endpoints. **NFR-SEC-8:** Dependency vulnerability scanning runs in CI. 

### 5.3 Privacy 

- **NFR-PRIV-1:** Users can export and delete all of their data. 

- **NFR-PRIV-2:** Only the minimum necessary data is sent to the LLM provider. 

- **NFR-PRIV-3:** Logs do not contain passwords, tokens, or full receipt contents. 

### 5.4 Reliability and availability 

- **NFR-REL-1:** Target availability of 99% for the hosted demo (best effort on free tiers). **NFR-REL-2:** Failed background jobs retry with exponential backoff and a dead-letter queue. 

Page 12 of 17 

Software Requirements Specification 

- **NFR-REL-3:** Database backups run daily where the hosting platform allows it. **NFR-REL-4:** If the LLM provider is unavailable, non-AI features continue to function and AI features degrade gracefully with a clear message. 

### 5.5 Usability and accessibility 

- **NFR-USA-1:** Adding an expense takes no more than three taps or steps on mobile. **NFR-USA-2:** Web meets WCAG 2.2 AA for core flows. 

- **NFR-USA-3:** Error messages are actionable and non-technical. 

### 5.6 Maintainability 

- **NFR-MAINT-1:** Strict TypeScript settings and linting across the monorepo. 

- **NFR-MAINT-2:** Automated tests: unit tests for domain logic, integration tests for the API, and end-to-end tests for key web flows. 

- **NFR-MAINT-3:** Target of at least 70% coverage on the API domain and shared packages. 

- **NFR-MAINT-4:** Database changes are managed through versioned migrations. 

### 5.7 Portability and deployment 

- **NFR-PORT-1:** The full stack runs locally with Docker Compose and a single setup command. 

- **NFR-PORT-2:** CI/CD pipelines run lint, type checks, tests, and build on every pull request, and deploy on merge to the main branch. 

### 5.8 Observability 

- **NFR-OBS-1:** Structured logs with request IDs. 

- **NFR-OBS-2:** Health check endpoint and basic error tracking. 

- **NFR-OBS-3:** Dashboards or logs for AI usage, latency, and cost. 

Page 13 of 17 

Software Requirements Specification 

## 6. Data Requirements 

### 6.1 Core entities 

|Entity|Key attributes|
|---|---|
|User|id, email, passwordHash, defaultCurrency,<br>timeZone, aiEnabled, createdAt|
|Expense|id (client UUID), userId, amountMinor, currency,<br>date, categoryId, merchant, note, version,<br>updatedAt, deletedAt|
|Category|id, userId (nullable for defaults), name, color,<br>archivedAt|
|Budget|id, userId, categoryId (nullable for overall), month,<br>limitMinor, currency|
|RecurringRule|id, userId, template fields, frequency, nextRunAt|
|Receipt|id, expenseId (nullable), storageKey, status,<br>parsedResult (JSON), createdAt|
|Tag / ExpenseTag|many-to-many link between expenses and tags|
|AiRequestLog|id, userId, feature, model, tokensIn, tokensOut,<br>costEstimate, latencyMs, status|
|CategorySuggestionEvent|id, expenseId, suggestedCategoryId,<br>acceptedCategoryId, createdAt|
|RefreshToken / Session|id, userId, tokenHash, deviceInfo, expiresAt,<br>revokedAt|



### 6.2 Data rules 

- Money is stored as integer minor units with a currency code. 

- All timestamps are stored in UTC; display uses the user's time zone. 

- Expenses carry a monotonically increasing version for sync and conflict detection. Retention: soft-deleted records are purged after a defined period (default 30 days); AI logs are retained for 90 days. 

Page 14 of 17 

Software Requirements Specification 

## 7. System Architecture Overview 

```
[Next.js Web]   [Expo Mobile (SQLite)]
       \             /
        \           /
      [NestJS API  (REST + OpenAPI)]
   auth | expenses | categories | budgets | reports | ai | files
        |          |            |             |
   PostgreSQL     Redis     S3 storage    LLM provider
                 (queue,
                 cache)
```

#### **Proposed technology stack** 

|Layer|Choice|
|---|---|
|Web|Next.js (App Router), TanStack Query|
|Mobile|React Native, Expo, Expo Router, expo-sqlite|
|API|NestJS, Prisma or Drizzle, PostgreSQL|
|Queue and cache|BullMQ, Redis|
|Shared|Zod schemas, money utilities, pnpm workspaces,<br>Turborepo|
|Testing|Vitest or Jest, Playwright|
|Delivery|GitHub Actions, Docker; Vercel (web),<br>Railway/Render/Fly.io (API), Expo EAS (mobile)|



## 8. Constraints, Risks, and Mitigations 

|Risk|Impact|Mitigation|
|---|---|---|
|Scope too large for one<br>developer|Unfinished product|Deliver in vertical slices; web and API<br>first, then mobile, then AI|
|Offline sync complexity|Data loss or<br>duplicates|Idempotent writes, version numbers,<br>documented conflict policy, sync<br>tests|



Page 15 of 17 

Software Requirements Specification 

|Risk|Impact|Mitigation|
|---|---|---|
|LLM cost overruns|Unexpected bills|Quotas, caching, input limits, usage<br>dashboard|
|Incorrect AI extraction|Bad data|Human confirmation, schema<br>validation, eval suite|
|Prompt injection via<br>receipts or notes|Data leakage or<br>misuse|Untrusted-input handling, server-<br>side identity, scoped tools|
|Free-tier hosting limits|Slow or unavailable<br>demo|Keep demo data small; document<br>limits; provide a local Docker setup|
|Privacy concerns about<br>third-party AI|User trust|Clear disclosure, opt-out, data<br>minimization|



## 9. Release Plan and Milestones 

|Milestone|Deliverables|
|---|---|
|M1: Foundation|Monorepo, CI, NestJS API with auth, expense and<br>category CRUD, Docker Compose|
|M2: Web client|Login, expense list and forms, filters, monthly<br>summary, CSV export|
|M3: Mobile client|Core flows, camera capture, secure token storage|
|M4: AI core|AI module, receipt scanning, smart categorization,<br>guardrails, eval suite|
|M5: Offline sync|Local database, sync queue, delta endpoint,<br>conflict handling|
|M6: Insights|Budgets, charts, natural-language entry, chat<br>assistant, monthly insights|
|M7: Polish|Demo account, documentation, accessibility pass,<br>screenshots and demo video, deployment|



Page 16 of 17 

Software Requirements Specification 

## 10. Acceptance Criteria 

The project is considered complete when: 

1. All **Must** requirements pass automated or documented manual tests. 

2. A user can register, add an expense on mobile offline, reconnect, and see it on web without duplicates. 

3. A receipt photo yields a pre-filled expense that the user can confirm. 

4. The AI chat answers at least five representative spending questions with figures matching direct SQL results. 

5. Cross-user data access tests pass for all API endpoints and AI tools. 

6. CI is green, and the live demo and README (architecture diagram, AI design decisions, eval results) are published. 

## 11. Out of Scope (Version 1.0) 

- Bank account aggregation (e.g., Open Banking or Plaid) 

- Payments or money transfers 

- Native tablet or desktop applications 

- Team or business accounting features, invoicing, and tax filing 

- Fine-tuning or hosting custom models 

## 12. Open Questions 

- Which LLM provider and model tier will be used for vision versus text tasks? 

- Will shared expenses between users be included in v1.0 or deferred? 

- Is WatermelonDB or plain expo-sqlite with a custom sync layer preferred for mobile storage? 

- Which hosting providers will be used, and what budget applies to AI usage? 

Page 17 of 17 

