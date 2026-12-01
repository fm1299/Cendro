/** Sets data up through the web app's own server, the way its pages do, with the session the browser has. */
import type { APIRequestContext } from '@playwright/test';
import { v7 as uuidv7 } from 'uuid';

import type { Account } from './fixtures';

/** What the web app's server asks of every request that changes something. */
const FROM_THE_APP = { origin: 'http://localhost:3000', 'x-requested-with': 'fetch' };

type Body = Record<string, unknown>;

async function send<T>(
  request: APIRequestContext,
  method: 'post' | 'patch' | 'put',
  path: string,
  data?: Body,
) {
  const response = await request[method](`/api${path}`, { headers: FROM_THE_APP, ...(data && { data }) });
  if (!response.ok()) {
    throw new Error(
      `${method.toUpperCase()} ${path} answered ${response.status()}: ${await response.text()}`,
    );
  }
  return (await response.json()) as T;
}

async function read<T>(request: APIRequestContext, path: string): Promise<T> {
  const response = await request.get(`/api${path}`);
  if (!response.ok()) {
    throw new Error(`GET ${path} answered ${response.status()}: ${await response.text()}`);
  }
  return (await response.json()) as T;
}

/** Registers an account. The browser context the request belongs to is signed in afterwards. */
export async function registerViaApi(
  request: APIRequestContext,
  { email, password }: Account,
  { defaultCurrency = 'EUR', timeZone = 'Europe/Madrid' } = {},
): Promise<void> {
  await send(request, 'post', '/auth/register', { email, password, defaultCurrency, timeZone });
}

export type SeededCategory = { id: string; name: string; defaultKey: string | null; color: string };

export function listCategories(request: APIRequestContext): Promise<SeededCategory[]> {
  return read(request, '/categories');
}

export type SeededExpense = { id: string; version: number };

export function createExpenseViaApi(request: APIRequestContext, body: Body): Promise<SeededExpense> {
  return send(request, 'post', '/expenses', {
    id: uuidv7(),
    amountMinor: 1000,
    currency: 'EUR',
    occurredOn: '2026-06-15',
    ...body,
  });
}

export function createCategoryViaApi(request: APIRequestContext, body: Body = {}): Promise<SeededCategory> {
  return send(request, 'post', '/categories', { id: uuidv7(), name: 'Pets', color: '#7B1FA2', ...body });
}

export function createTagViaApi(request: APIRequestContext, name: string): Promise<{ id: string }> {
  return send(request, 'post', '/tags', { id: uuidv7(), name });
}

export function updateExpenseViaApi(
  request: APIRequestContext,
  id: string,
  body: Body,
): Promise<SeededExpense> {
  return send(request, 'patch', `/expenses/${id}`, body);
}
