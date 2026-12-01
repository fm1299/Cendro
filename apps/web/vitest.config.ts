import path from 'node:path';

import { vitestPreset } from '@expenses/config/vitest/preset';
import { defineConfig, mergeConfig } from 'vitest/config';

const config = mergeConfig(
  vitestPreset,
  defineConfig({
    resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
    test: {
      // A spec that renders components says `// @vitest-environment jsdom` at its top.
      setupFiles: ['./src/test-setup.ts'],
      // `server-only` throws outside a server bundle, which is the point of it, so tests get an empty stand-in.
      alias: { 'server-only': path.resolve(import.meta.dirname, 'src/test-server-only.ts') },
    },
  }),
);

// Unit coverage is for the logic: helpers, the server's proxy and the inputs. Pages and layout are covered by
// the end-to-end tests (NFR-MAINT-3).
config.test.coverage.include = ['src/lib/**/*.{ts,tsx}', 'src/server/**/*.ts', 'src/components/money*.tsx'];
config.test.coverage.exclude = [
  ...config.test.coverage.exclude,
  'src/**/*.test.{ts,tsx}',
  'src/lib/api.ts',
  'src/lib/utils.ts',
];

export default config;
