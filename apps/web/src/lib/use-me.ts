'use client';

import type { Me } from '@expenses/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from './api';

export const ME_QUERY_KEY = ['me'] as const;

/** The signed-in user's account. */
export function useMe() {
  return useQuery({
    queryKey: ME_QUERY_KEY,
    queryFn: ({ signal }) => api.me.get(signal),
    staleTime: 5 * 60_000,
  });
}

/** Keeps the cached account in step with what the API just said. */
export function useSetMe() {
  const queryClient = useQueryClient();
  return (me: Me) => {
    queryClient.setQueryData(ME_QUERY_KEY, me);
  };
}
