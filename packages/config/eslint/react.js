import eslintReact from '@eslint-react/eslint-plugin';
import { defineConfig } from 'eslint/config';
import jsxA11y from 'eslint-plugin-jsx-a11y-x';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

/** Overlay for React code (web and mobile). Apply it on top of `base`. */
export const react = defineConfig(
  eslintReact.configs['recommended-typescript'],
  reactHooks.configs.flat.recommended,
  jsxA11y.configs.recommended,
  {
    languageOptions: { globals: globals.browser },
  },
  {
    // Next.js and Expo Router require a default export from route files.
    files: [
      '**/app/**/{page,layout,loading,error,global-error,not-found,template,default}.tsx',
      'apps/mobile/app/**/*.tsx',
      '**/src/i18n/request.ts',
    ],
    rules: { 'no-restricted-syntax': 'off' },
  },
);
