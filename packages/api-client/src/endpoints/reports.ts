import { type ReportSummary, reportSummarySchema } from '@expenses/shared';

import type { HttpClient } from '../http.js';

export function reportEndpoints(http: HttpClient) {
  return {
    /** A month of spending by category, as `YYYY-MM`. Without a month, the current one in the user's time zone. */
    summary: (month?: string, signal?: AbortSignal): Promise<ReportSummary> =>
      http.request(
        { method: 'GET', path: '/reports/summary', query: { month }, signal },
        reportSummarySchema,
      ),
  };
}
