import { fileURLToPath } from 'node:url';

import { ESLint, type Linter } from 'eslint';
import { defineConfig } from 'eslint/config';
import { describe, expect, it } from 'vitest';

// @ts-expect-error -- plain JavaScript config without type declarations
import * as baseModule from '../eslint/base.js';
// @ts-expect-error -- plain JavaScript config without type declarations
import * as nestModule from '../eslint/nest.js';
// @ts-expect-error -- plain JavaScript config without type declarations
import * as reactModule from '../eslint/react.js';

const { base } = baseModule as { base: Linter.Config[] };
const { nest } = nestModule as { nest: Linter.Config[] };
const { react } = reactModule as { react: Linter.Config[] };

const rootDir = fileURLToPath(new URL('..', import.meta.url));

/** Lints a snippet as if it were the given file and returns the ids of the rules that fired. */
async function lint(code: string, filePath: string, overlay: Linter.Config[] = []): Promise<string[]> {
  const eslint = new ESLint({
    cwd: rootDir,
    overrideConfigFile: true,
    overrideConfig: defineConfig(base, overlay, {
      files: ['**/*.{ts,tsx}'],
      languageOptions: {
        parserOptions: {
          // The snippets don't exist on disk, so let the project service type them anyway.
          projectService: { allowDefaultProject: ['*.ts', '*.tsx'] },
          tsconfigRootDir: rootDir,
        },
      },
    }),
  });
  const [result] = await eslint.lintText(code, { filePath });
  return (result?.messages ?? []).map((message) => message.ruleId ?? `fatal: ${message.message}`);
}

describe('base config', () => {
  it('accepts clean code', async () => {
    await expect(lint('export const total = 1 + 2;\n', 'sample.ts')).resolves.toEqual([]);
  });

  it.each([
    ['any', 'export const value: any = 1;\n', '@typescript-eslint/no-explicit-any'],
    [
      'non-null assertions',
      'export const first = (items: string[]) => items[0]!;\n',
      '@typescript-eslint/no-non-null-assertion',
    ],
    ['default exports', 'const value = 1;\nexport default value;\n', 'no-restricted-syntax'],
  ])('rejects %s', async (_name, code, ruleId) => {
    await expect(lint(code, 'sample.ts')).resolves.toContain(ruleId);
  });

  it('allows default exports in tool config files', async () => {
    await expect(lint('export default {};\n', 'sample.config.ts')).resolves.not.toContain(
      'no-restricted-syntax',
    );
  });
});

describe('nest overlay', () => {
  const decoratedModule = [
    'const Module = (): ClassDecorator => () => undefined;',
    '@Module()',
    'export class AppModule {}',
    '',
  ].join('\n');

  it('allows an empty decorated module class', async () => {
    await expect(lint(decoratedModule, 'sample.ts', nest)).resolves.toEqual([]);
  });
});

describe('react overlay', () => {
  it('enforces the rules of hooks', async () => {
    const code = [
      "import { useState } from 'react';",
      'export function Counter({ enabled }: { enabled: boolean }) {',
      '  if (enabled) {',
      '    useState(0);',
      '  }',
      '  return null;',
      '}',
      '',
    ].join('\n');

    await expect(lint(code, 'sample.tsx', react)).resolves.toContain('react-hooks/rules-of-hooks');
  });

  it('reports an image without alt text', async () => {
    const code = 'export const Logo = () => <img src="/logo.png" />;\n';

    await expect(lint(code, 'sample.tsx', react)).resolves.toContain('jsx-a11y-x/alt-text');
  });

  // The one thing the a11y plugin uses `minimatch` for, which pnpm-workspace.yaml overrides.
  it('matches control components by wildcard', async () => {
    const rule = 'jsx-a11y-x/label-has-associated-control';
    const overlay = defineConfig(react, {
      files: ['**/*.tsx'],
      rules: { [rule]: ['error', { controlComponents: ['*Field'], assert: 'nesting' }] },
    });
    const labelling = (child: string) =>
      `declare const ${child}: () => null;\nexport const Form = () => <label>Name<${child} /></label>;\n`;

    await expect(lint(labelling('TextField'), 'sample.tsx', overlay)).resolves.not.toContain(rule);
    await expect(lint(labelling('Spacer'), 'sample.tsx', overlay)).resolves.toContain(rule);
  });
});
