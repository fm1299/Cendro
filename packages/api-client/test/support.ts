/** Fixtures and a fake `fetch` for the specs. It is not part of the package's exports. */
import { vi } from 'vitest';

export const ID = '01890a5d-ac96-774b-bcce-b302099a8057';
export const OTHER_ID = '01890a5d-ac96-774b-bcce-b302099a8058';
const NOW = '2026-06-15T09:30:00.000Z';

export const me = {
  id: ID,
  email: 'ana@example.com',
  defaultCurrency: 'EUR',
  timeZone: 'Europe/Madrid',
  locale: 'en',
  aiEnabled: false,
  aiConsentAt: null,
  budgetThresholds: [80, 100],
  role: 'user',
  isDemo: false,
};

export const tokens = {
  accessToken: 'access',
  accessTokenExpiresAt: '2026-06-15T09:45:00.000Z',
  refreshToken: 'refresh',
  refreshTokenExpiresAt: '2026-07-15T09:30:00.000Z',
};

export const expense = {
  id: ID,
  amountMinor: 450,
  currency: 'EUR',
  fxRate: '1',
  fxSource: 'identity',
  amountDefaultMinor: 450,
  defaultCurrency: 'EUR',
  occurredOn: '2026-06-15',
  categoryId: null,
  merchant: 'Cafe',
  note: null,
  tagIds: [],
  receiptIds: [],
  source: 'manual',
  recurringRuleId: null,
  version: 1,
  createdAt: NOW,
  updatedAt: NOW,
  deletedAt: null,
};

export const category = {
  id: ID,
  name: 'Groceries',
  color: '#2E7D32',
  icon: null,
  defaultKey: 'groceries',
  archivedAt: null,
  version: 1,
  updatedAt: NOW,
  deletedAt: null,
};

export const tag = { id: ID, name: 'work', version: 1, updatedAt: NOW, deletedAt: null };

export const problem = (status: number, code: string, extra: object = {}) => ({
  type: 'about:blank',
  title: 'Problem',
  status,
  code,
  requestId: 'req-1',
  ...extra,
});

export const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

export const problemResponse = (status: number, code: string, extra: object = {}) =>
  new Response(JSON.stringify(problem(status, code, extra)), {
    status,
    headers: { 'content-type': 'application/problem+json' },
  });

export const emptyResponse = (status = 204) => new Response(null, { status });

/** A `fetch` that answers with the given responses in turn. */
export function fakeFetch(...responses: (Response | Error)[]) {
  const queue = [...responses];
  const fn = vi.fn<typeof fetch>(() => {
    const next = queue.shift();
    if (!next) {
      return Promise.reject(new Error('No response was queued'));
    }
    return next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
  });
  return fn;
}

/** The URL and options of the n-th call. */
export function callOf(fn: ReturnType<typeof fakeFetch>, n = 0) {
  const [input, init] = fn.mock.calls[n] ?? [];
  const headers = new Headers(init?.headers);
  return {
    url: typeof input === 'string' ? input : '',
    method: init?.method,
    body: typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined,
    headers,
  };
}

export const summary = {
  month: '2026-06',
  currency: 'EUR',
  totalMinor: 3000,
  count: 3,
  byCategory: [
    { categoryId: ID, totalMinor: 2000, count: 2, pctOfTotal: 66.7 },
    { categoryId: null, totalMinor: 1000, count: 1, pctOfTotal: 33.3 },
  ],
};
