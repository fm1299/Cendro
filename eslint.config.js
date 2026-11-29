import { base } from '@expenses/config/eslint/base';
import { nest } from '@expenses/config/eslint/nest';
import { react } from '@expenses/config/eslint/react';
import { defineConfig } from 'eslint/config';

export default defineConfig(
  base,
  { files: ['apps/api/**/*.ts'], extends: [nest] },
  { files: ['apps/web/**/*.{ts,tsx}', 'apps/mobile/**/*.{ts,tsx}'], extends: [react] },
  { languageOptions: { parserOptions: { tsconfigRootDir: import.meta.dirname } } },
);
