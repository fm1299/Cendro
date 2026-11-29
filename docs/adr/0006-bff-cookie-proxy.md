# ADR-0006: A Next.js same-origin BFF for web sessions

- **Status:** Accepted
- **Date:** 2026-11-28
- **Related:** FR-AUTH-2, FR-AUTH-3, FR-AUTH-4, NFR-SEC-4 (CSRF), §7 delivery (Vercel web, separate API host); ARCHITECTURE.md §6

## Context
The web client must keep session credentials in httpOnly, Secure cookies (FR-AUTH-3), while the mobile client
keeps tokens in platform secure storage (FR-AUTH-4). The planned hosting puts the web app on Vercel
(`*.vercel.app`) and the API on Railway or Fly.io, which is **a different site**.

Cookies set by the API would be third-party from the browser's point of view, and modern browsers block or
partition third-party cookies. A shared parent domain (`app.example.com` and `api.example.com`) would fix this,
but it needs a purchased domain and still leaves the API supporting two auth mechanisms (cookies and Bearer) plus
CSRF defences.

## Decision
The web app will include a **Backend-for-Frontend proxy** in Next.js route handlers, and **the API will only
accept Bearer tokens**:
- **Same origin:** the browser calls `/api/*` on the web origin only, and `src/app/api/[...path]/route.ts`
  forwards requests to `API_URL` with `Authorization: Bearer <access>`.
- **Cookies:** tokens are stored in `__Host-at` and `__Host-rt` cookies (httpOnly, Secure, SameSite=Lax, Path=/)
  and never reach client-side JavaScript.
- **Auth routes:** `/api/auth/login`, `/register`, `/logout` and `/demo` call the API and translate between token
  JSON and cookies.
- **Refresh:** on `401 TOKEN_EXPIRED` the proxy refreshes once, retries the original request and sets the rotated
  cookies.
- **CSRF:** mutating requests must carry an `Origin` that matches the app origin **and** the header
  `X-Requested-With: fetch`, on top of SameSite=Lax.
- **Mobile** talks to the API directly with Bearer tokens from `expo-secure-store`, through a single-flight
  refresh mutex.

## Alternatives considered
| Option | Why not chosen |
|---|---|
| API sets cookies directly, with a custom domain and subdomains | Needs a paid domain, the API has to handle both cookies and Bearer tokens, and CSRF lives in the API. |
| Tokens in `localStorage` / memory on the web | Violates FR-AUTH-3, and an XSS bug would expose the tokens. |
| Auth.js (NextAuth) as the session layer | Adds a second identity system next to our own. Our refresh rotation and reuse detection would have to be bridged into its callbacks. |
| `SameSite=None` third-party cookies | Increasingly blocked or partitioned by browsers, and weaker CSRF posture. |

## Consequences
**Positive**
- One auth mechanism in the API (Bearer JWT) for every client, which simplifies guards and tests.
- Works on free `*.vercel.app` domains with no custom domain needed.
- Tokens are never readable by browser JavaScript, and CSRF is handled in one small, tested module.

**Negative / trade-offs**
- An extra network hop (browser → Vercel → API) adds latency. Pairing regions (Vercel function region near the
  API) keeps it small.
- The proxy must stream large responses (CSV export, SSE chat) without buffering them. This needs explicit tests.
- Vercel function limits (duration, body size) apply to proxied requests. Receipt uploads avoid them by going
  straight to S3 with presigned URLs.

**Follow-ups**
- PLAN.md 2.3: `session.ts`, `csrf.ts`, `api-proxy.ts` with unit tests, and the auth E2E.
- PLAN.md 6.7: confirm that SSE streams pass through the proxy unbuffered.
