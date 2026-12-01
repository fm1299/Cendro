import {
  type DeleteAccount,
  type Me,
  meSchema,
  type RegisterPushToken,
  type UpdateMe,
} from '@expenses/shared';

import type { HttpClient } from '../http.js';

export function meEndpoints(http: HttpClient) {
  return {
    get: (signal?: AbortSignal): Promise<Me> =>
      http.request({ method: 'GET', path: '/me', signal }, meSchema),
    update: (body: UpdateMe): Promise<Me> => http.request({ method: 'PATCH', path: '/me', body }, meSchema),
    delete: (body: DeleteAccount): Promise<void> => http.send({ method: 'DELETE', path: '/me', body }),
    registerPushToken: (body: RegisterPushToken): Promise<void> =>
      http.send({ method: 'POST', path: '/me/push-tokens', body }),
    /** A link to the download of all of the user's data. */
    exportUrl: (): string => http.url('/me/export'),
  };
}
