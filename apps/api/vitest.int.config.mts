import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

/** Tests that boot the application. `pnpm test:int` runs them. */
export default defineConfig({
  plugins: [swc.vite({ module: { type: 'es6' } })],
  oxc: false,
  test: {
    environment: 'node',
    include: ['test/**/*.int-spec.ts'],
    // Starts PostgreSQL once for the run, so these tests need Docker.
    globalSetup: ['test/support/global-setup.ts'],
    restoreMocks: true,
    unstubEnvs: true,
    testTimeout: 30_000,
    hookTimeout: 120_000,
  },
});
