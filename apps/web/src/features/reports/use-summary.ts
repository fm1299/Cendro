'use client';

import { useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api';
import { REPORTS_QUERY_KEY } from '@/lib/query-keys';

/** A month of spending by category. */
export function useSummary(month: string | null) {
  return useQuery({
    queryKey: [...REPORTS_QUERY_KEY, 'summary', month],
    queryFn: ({ signal }) => api.reports.summary(month ?? undefined, signal),
    enabled: month !== null,
  });
}
