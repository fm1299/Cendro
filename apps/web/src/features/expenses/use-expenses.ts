'use client';

import { useInfiniteQuery } from '@tanstack/react-query';

import { api } from '@/lib/api';
import { EXPENSES_QUERY_KEY } from '@/lib/query-keys';

import type { ExpenseFilters } from './filters';

export const PAGE_SIZE = 25;

/** The expenses the filters match, a page at a time. */
export function useExpenses(filters: ExpenseFilters) {
  return useInfiniteQuery({
    queryKey: [...EXPENSES_QUERY_KEY, 'list', filters],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      api.expenses.list({ ...filters, limit: PAGE_SIZE, ...(pageParam && { cursor: pageParam }) }, signal),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}
