import { defineConfig } from 'vitest/config';

/** Shared unit-test settings. Packages extend it with `mergeConfig`. */
export const vitestPreset = defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.spec.{ts,tsx}'],
    restoreMocks: true,
    unstubEnvs: true,
    unstubGlobals: true,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/**/*.spec.{ts,tsx}', 'src/**/index.ts'],
      reporter: ['text', 'lcov'],
      // NFR-MAINT-3. Packages with a higher target override this.
      thresholds: { lines: 70, functions: 70, branches: 70, statements: 70 },
    },
  },
});
