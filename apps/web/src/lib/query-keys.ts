/**
 * Keys of cached data that more than one feature changes. A change drops everything under its key, so
 * that every screen that shows the data shows what it is now.
 */
export const EXPENSES_QUERY_KEY = ['expenses'] as const;
export const REPORTS_QUERY_KEY = ['reports'] as const;
