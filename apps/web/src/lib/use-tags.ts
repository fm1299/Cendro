'use client';

import type { Tag } from '@expenses/shared';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { api } from './api';

export const TAGS_QUERY_KEY = ['tags'] as const;

export function useTags() {
  const query = useQuery({
    queryKey: TAGS_QUERY_KEY,
    queryFn: ({ signal }) => api.tags.list(signal),
    staleTime: 5 * 60_000,
  });
  const byId = useMemo(
    () => new Map<string, Tag>((query.data ?? []).map((tag) => [tag.id, tag])),
    [query.data],
  );
  return { ...query, byId };
}
