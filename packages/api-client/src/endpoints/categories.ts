import {
  type Category,
  type CategoryListQuery,
  categorySchema,
  type CreateCategory,
  type UpdateCategory,
} from '@expenses/shared';

import { arrayOf, type HttpClient } from '../http.js';

const categoryListSchema = arrayOf(categorySchema);

const path = (id: string) => `/categories/${encodeURIComponent(id)}`;

export function categoryEndpoints(http: HttpClient) {
  return {
    list: (query: Partial<CategoryListQuery> = {}, signal?: AbortSignal): Promise<Category[]> =>
      http.request({ method: 'GET', path: '/categories', query, signal }, categoryListSchema),
    create: (body: CreateCategory): Promise<Category> =>
      http.request({ method: 'POST', path: '/categories', body }, categorySchema),
    update: (id: string, body: UpdateCategory): Promise<Category> =>
      http.request({ method: 'PATCH', path: path(id), body }, categorySchema),
    archive: (id: string): Promise<Category> =>
      http.request({ method: 'POST', path: `${path(id)}/archive` }, categorySchema),
    unarchive: (id: string): Promise<Category> =>
      http.request({ method: 'POST', path: `${path(id)}/unarchive` }, categorySchema),
  };
}
