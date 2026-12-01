/** Lints snippets with the repository's own ESLint config, as the files they would be. */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { ESLint } from 'eslint';
import tseslint from 'typescript-eslint';
import { describe, expect, it } from 'vitest';

// @ts-expect-error -- plain JavaScript config without type declarations
import * as boundariesModule from '../../../eslint.boundaries.js';

const { tableOwners } = boundariesModule as { tableOwners: Record<string, string[]> };
const root = fileURLToPath(new URL('../../..', import.meta.url));

const eslint = new ESLint({
  cwd: root,
  // The snippets don't exist on disk, so nothing could type them.
  overrideConfig: [{ files: ['**/*.{ts,tsx}'], ...tseslint.configs.disableTypeChecked }],
});

const BOUNDARY_RULES = ['no-restricted-syntax', 'no-restricted-globals', 'no-restricted-properties'];

async function refuses(filePath: string, code: string): Promise<boolean> {
  const [result] = await eslint.lintText(code, { filePath: join(root, filePath) });
  const messages = result?.messages ?? [];
  expect(messages.filter((message) => message.fatal)).toEqual([]);
  return messages.some((message) => BOUNDARY_RULES.includes(message.ruleId ?? ''));
}

const writing = (call: string) => `export const write = () => ${call};\n`;
const modules = 'apps/api/src/modules';

describe('table ownership', { timeout: 60_000 }, () => {
  it.each(['db.insert(expenses)', 'tx.update(expenses)', 'tx.delete(expenseTags)'])(
    'lets the owning module do %s',
    async (call) => {
      await expect(refuses(`${modules}/expenses/expenses.repository.ts`, writing(call))).resolves.toBe(false);
    },
  );

  it.each([
    ['another module', `${modules}/categories/categories.repository.ts`, 'db.insert(expenses)'],
    ['another module, through a namespace', `${modules}/tags/tags.repository.ts`, 'db.update(schema.users)'],
    ['a module that owns no tables', `${modules}/reports/reports.repository.ts`, 'db.delete(expenses)'],
    ['code outside the modules', 'apps/api/src/common/cleanup.ts', 'db.delete(refreshTokens)'],
  ])('refuses a write by %s', async (_who, filePath, call) => {
    await expect(refuses(filePath, writing(call))).resolves.toBe(true);
  });

  it('allows reading another module’s table', async () => {
    const code = writing('db.select().from(tags)');

    await expect(refuses(`${modules}/expenses/expenses.repository.ts`, code)).resolves.toBe(false);
  });

  it('keeps the rule against default exports', async () => {
    const code = 'const value = 1;\nexport default value;\n';

    await expect(refuses(`${modules}/tags/tags.service.ts`, code)).resolves.toBe(true);
  });

  it('lists the tables docs/ARCHITECTURE.md gives each module', () => {
    const architecture = readFileSync(join(root, 'docs/ARCHITECTURE.md'), 'utf8');
    const section = architecture.slice(
      architecture.indexOf('### 3.2 Table ownership'),
      architecture.indexOf('### 3.3 Tables'),
    );
    const camelCase = (name: string) => name.replace(/_(\w)/g, (_, letter: string) => letter.toUpperCase());
    const documented = Object.fromEntries(
      [...section.matchAll(/^\| (\w+) \| (`.*) \|\r?$/gm)].map(([, module = '', cell = '']) => [
        module,
        // Only the names before any remark about them.
        [...(cell.split('(')[0] ?? '').matchAll(/`(\w+)`/g)].map(([, table = '']) => camelCase(table)),
      ]),
    );

    expect(tableOwners).toEqual(documented);
  });

  it('gives every table in the schema an owner', () => {
    const schema = join(root, 'apps/api/src/infra/db/schema');
    const tables = readdirSync(schema)
      .flatMap((file) => [
        ...readFileSync(join(schema, file), 'utf8').matchAll(/export const (\w+) = pgTable\(/g),
      ])
      .map(([, table]) => table);
    const owned = Object.values(tableOwners).flat();

    expect(tables.length).toBeGreaterThan(5);
    expect(tables.filter((table) => !owned.includes(table ?? ''))).toEqual([]);
  });
});

describe('clients-use-api-client', { timeout: 60_000 }, () => {
  const call = "export const load = () => fetch('/api/me');\n";

  it.each([
    'apps/web/src/features/expenses/load.ts',
    'apps/web/src/lib/load.ts',
    'apps/mobile/src/sync/load.ts',
  ])('refuses fetch in %s', async (filePath) => {
    await expect(refuses(filePath, call)).resolves.toBe(true);
    await expect(refuses(filePath, call.replace('fetch(', 'window.fetch('))).resolves.toBe(true);
  });

  it.each(['apps/web/src/server/api-proxy.ts', 'packages/api-client/src/client.ts'])(
    'allows it in %s',
    async (filePath) => {
      await expect(refuses(filePath, call)).resolves.toBe(false);
    },
  );
});
