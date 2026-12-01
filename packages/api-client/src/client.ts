import { authEndpoints, sessionEndpoints } from './endpoints/auth.js';
import { categoryEndpoints } from './endpoints/categories.js';
import { expenseEndpoints } from './endpoints/expenses.js';
import { meEndpoints } from './endpoints/me.js';
import { reportEndpoints } from './endpoints/reports.js';
import { tagEndpoints } from './endpoints/tags.js';
import { type ApiClientOptions, createHttpClient } from './http.js';

/** The typed client: one group of calls per area of the API. */
export function createApiClient(options: ApiClientOptions) {
  const http = createHttpClient(options);
  return {
    /** For clients that hold their own tokens. The web app uses `session` instead. */
    auth: authEndpoints(http),
    /** For the web app, whose server keeps the tokens in cookies. */
    session: sessionEndpoints(http),
    me: meEndpoints(http),
    expenses: expenseEndpoints(http),
    categories: categoryEndpoints(http),
    tags: tagEndpoints(http),
    reports: reportEndpoints(http),
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
