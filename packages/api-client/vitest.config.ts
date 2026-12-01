import { vitestPreset } from '@expenses/config/vitest/preset';
import { defineConfig, mergeConfig } from 'vitest/config';

export default mergeConfig(
  vitestPreset,
  defineConfig({
    test: {
      coverage: { thresholds: { lines: 90, functions: 90, branches: 90, statements: 90 } },
    },
  }),
);
