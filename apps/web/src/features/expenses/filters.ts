import { type ExpenseFilter, expenseFilterSchema } from '@expenses/shared';

/** The filters of the expense list. They live in the address, so that a page can be shared and reloaded. */
export type ExpenseFilters = Partial<ExpenseFilter>;

type SearchParams = Pick<URLSearchParams, 'get' | 'getAll'>;

/** Parameters that may repeat. */
const REPEATED = ['categoryId', 'tagId'] as const;

const SCALARS = ['q', 'merchant', 'from', 'to', 'minAmount', 'maxAmount', 'sort', 'order'] as const;

export const DEFAULT_SORT = { sort: 'occurredOn', order: 'desc' } as const;

/** The default order isn't kept: it is what the list has without any. */
function withoutDefaultOrder(filters: ExpenseFilters): ExpenseFilters {
  const { sort, order, ...rest } = filters;
  if (
    (sort ?? DEFAULT_SORT.sort) === DEFAULT_SORT.sort &&
    (order ?? DEFAULT_SORT.order) === DEFAULT_SORT.order
  ) {
    return rest;
  }
  return { ...rest, ...(sort && { sort }), ...(order && { order }) };
}

/**
 * Reads the filters from an address. The address is the user's to edit, so each parameter is checked on its
 * own, and one that isn't valid is left out instead of spoiling the others.
 */
export function parseFilters(params: SearchParams): ExpenseFilters {
  const filters: Record<string, unknown> = {};
  const read = (name: keyof ExpenseFilter, value: unknown) => {
    const parsed = expenseFilterSchema.shape[name].safeParse(value);
    if (parsed.success && parsed.data !== undefined) {
      filters[name] = parsed.data;
    }
  };

  for (const name of SCALARS) {
    const value = params.get(name);
    if (value !== null && value !== '') {
      read(name, value);
    }
  }
  for (const name of REPEATED) {
    const values = params.getAll(name).filter((value) => value !== '');
    if (values.length > 0) {
      read(name, values);
    }
  }
  return withoutDefaultOrder(filters);
}

/** The query string of an address for the filters. */
export function filtersToSearch(filters: ExpenseFilters): string {
  const kept = withoutDefaultOrder(filters);
  const params = new URLSearchParams();
  for (const name of SCALARS) {
    const value = kept[name];
    if (value !== undefined && value !== '') {
      params.set(name, String(value));
    }
  }
  for (const name of REPEATED) {
    for (const value of kept[name] ?? []) {
      params.append(name, value);
    }
  }
  return params.toString();
}

/** The number of filters in use, which the order is not one of. */
export function activeFilterCount(filters: ExpenseFilters): number {
  return Object.entries(filters).filter(
    ([name, value]) => name !== 'sort' && name !== 'order' && (!Array.isArray(value) || value.length > 0),
  ).length;
}
