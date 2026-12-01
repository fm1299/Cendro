import { randomInt, randomUUID } from 'node:crypto';

import { test as base, expect } from '@playwright/test';

/** An address from the documentation range, for the web app's server to count rate limits by. */
function randomAddress(): string {
  return `198.51.100.${randomInt(1, 255)}`;
}

export type Account = { email: string; password: string };

/** A new account's details. Emails never repeat, so tests don't see each other's data. */
export function newAccount(): Account {
  return { email: `e2e-${randomUUID()}@example.com`, password: 'correct horse battery' };
}

/**
 * Every test has its own browser address. The web app's server passes it on to the API, which counts the
 * rate limits of signing in per address, so tests that register an account each would otherwise add up.
 */
export const test = base.extend({
  // Playwright's own fixture API: `provide` hands the value to the test, and the empty pattern is required.
  // eslint-disable-next-line no-empty-pattern
  extraHTTPHeaders: async ({}, provide) => {
    await provide({ 'x-forwarded-for': randomAddress() });
  },
});

export { expect };
