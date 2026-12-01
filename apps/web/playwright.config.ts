import { defineConfig, devices } from '@playwright/test';

const WEB_URL = 'http://localhost:3000';
const API_URL = 'http://localhost:3001';
/** Shared by the two servers below, so that the API counts rate limits per browser. */
const BFF_SECRET = 'e2e-only-secret-that-is-at-least-32-characters';

/**
 * The tests drive a built web app against the real API, PostgreSQL and Redis. Start them first with
 * `pnpm dev:setup`. Each test gets its own address (see `e2e/support/fixtures.ts`), so the rate limits for
 * signing in and registering don't add up across tests.
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: WEB_URL,
    trace: 'on-first-retry',
    locale: 'en-US',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'pnpm --filter @expenses/api start',
      url: `${API_URL}/v1/health/ready`,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
      env: { BFF_SECRET, TRUST_PROXY: '0', APP_ORIGIN: WEB_URL },
    },
    {
      command: 'pnpm build && pnpm start',
      url: WEB_URL,
      reuseExistingServer: !process.env.CI,
      timeout: 300_000,
      env: { API_URL, BFF_SECRET, APP_ORIGIN: WEB_URL, WEB_TRUST_PROXY: '1' },
    },
  ],
});
