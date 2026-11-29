import { defineConfig } from 'eslint/config';
import globals from 'globals';

/** Overlay for the NestJS API. Apply it on top of `base`. */
export const nest = defineConfig({
  languageOptions: { globals: globals.node },
  rules: {
    // Nest modules are decorated classes with no members.
    '@typescript-eslint/no-extraneous-class': ['error', { allowWithDecorator: true }],
    // Constructor injection reads parameter types at runtime. `import type` would erase them.
    '@typescript-eslint/consistent-type-imports': 'off',
  },
});
