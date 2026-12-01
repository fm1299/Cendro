import { type CreateTag, type Tag, tagSchema, type UpdateTag } from '@expenses/shared';

import { arrayOf, type HttpClient } from '../http.js';

const tagListSchema = arrayOf(tagSchema);

const path = (id: string) => `/tags/${encodeURIComponent(id)}`;

export function tagEndpoints(http: HttpClient) {
  return {
    list: (signal?: AbortSignal): Promise<Tag[]> =>
      http.request({ method: 'GET', path: '/tags', signal }, tagListSchema),
    create: (body: CreateTag): Promise<Tag> =>
      http.request({ method: 'POST', path: '/tags', body }, tagSchema),
    update: (id: string, body: UpdateTag): Promise<Tag> =>
      http.request({ method: 'PATCH', path: path(id), body }, tagSchema),
    delete: (id: string): Promise<void> => http.send({ method: 'DELETE', path: path(id) }),
  };
}
