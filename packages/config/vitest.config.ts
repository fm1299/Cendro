import { defineConfig, mergeConfig } from 'vitest/config';

import { vitestPreset } from './vitest/preset.ts';

export default mergeConfig(
  vitestPreset,
  defineConfig({
    // This package has no src/ directory. Type-aware linting is slow on a cold start.
    test: { include: ['test/**/*.spec.ts'], testTimeout: 30_000 },
  }),
);
