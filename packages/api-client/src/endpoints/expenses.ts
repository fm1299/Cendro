import {
  type CreateExpense,
  type Expense,
  type ExpenseFilter,
  type ExpenseListQuery,
  expenseSchema,
  type Page,
  pageSchema,
  type UpdateExpense,
} from '@expenses/shared';

import type { HttpClient } from '../http.js';

const expensePageSchema = pageSchema(expenseSchema);

/** Everything is optional: the server applies the defaults. */
export type ExpenseListParams = Partial<ExpenseListQuery>;

const path = (id: string) => `/expenses/${encodeURIComponent(id)}`;

export function expenseEndpoints(http: HttpClient) {
  return {
    list: (query: ExpenseListParams = {}, signal?: AbortSignal): Promise<Page<Expense>> =>
      http.request({ method: 'GET', path: '/expenses', query, signal }, expensePageSchema),
    get: (id: string): Promise<Expense> => http.request({ method: 'GET', path: path(id) }, expenseSchema),
    /** Sending the same `id` and body again is safe: the server answers with the expense it already has. */
    create: (body: CreateExpense): Promise<Expense> =>
      http.request({ method: 'POST', path: '/expenses', body }, expenseSchema),
    update: (id: string, body: UpdateExpense): Promise<Expense> =>
      http.request({ method: 'PATCH', path: path(id), body }, expenseSchema),
    delete: (id: string): Promise<void> => http.send({ method: 'DELETE', path: path(id) }),
    /** A link to the CSV of the expenses the filters match. */
    exportCsvUrl: (filter: Partial<ExpenseFilter> = {}): string => http.url('/expenses/export.csv', filter),
  };
}
