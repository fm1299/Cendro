import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

/** Timed runs of the application, for `pnpm bench`. They need Docker, like the integration tests. */
export default defineConfig({
  plugins: [swc.vite({ module: { type: 'es6' } })],
  oxc: false,
  test: {
    environment: 'node',
    include: ['test/perf/*.bench.ts'],
    globalSetup: ['test/support/global-setup.ts'],
    // So that the table of timings is printed.
    disableConsoleIntercept: true,
    testTimeout: 300_000,
    hookTimeout: 300_000,
  },
});
