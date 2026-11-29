import { vitestPreset } from '@expenses/config/vitest/preset';
import swc from 'unplugin-swc';
import { defineConfig, mergeConfig } from 'vitest/config';

const config = mergeConfig(
  vitestPreset,
  defineConfig({
    // SWC emits the decorator metadata that Nest's dependency injection reads. The default transform doesn't.
    plugins: [swc.vite({ module: { type: 'es6' } })],
    oxc: false,
  }),
);

// Assigned after merging, which would otherwise append to the preset's list. Unit coverage is for shared
// building blocks and domain code (NFR-MAINT-3); controllers and wiring are covered by `test:int`.
config.test.coverage.include = ['src/common/**/*.ts', 'src/config/env.schema.ts', 'src/**/domain/**/*.ts'];

export default config;
