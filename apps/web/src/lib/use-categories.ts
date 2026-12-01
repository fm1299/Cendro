'use client';

import type { Category } from '@expenses/shared';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { api } from './api';

export const CATEGORIES_QUERY_KEY = ['categories'] as const;

/**
 * Every category, archived ones too, so that an expense can show the category it has even after it was
 * archived. Forms that choose a category filter the archived ones out themselves.
 */
export function useCategories() {
  const query = useQuery({
    queryKey: CATEGORIES_QUERY_KEY,
    queryFn: ({ signal }) => api.categories.list({ includeArchived: true }, signal),
    staleTime: 5 * 60_000,
  });
  const byId = useMemo(
    () => new Map<string, Category>((query.data ?? []).map((category) => [category.id, category])),
    [query.data],
  );
  return { ...query, byId };
}
