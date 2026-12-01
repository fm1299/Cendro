/**
 * Runs the repository's `.dependency-cruiser.cjs` over a made-up workspace, since most of what it guards
 * against is code nobody should write, and some of it guards apps that don't exist yet.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { cruise, type IConfiguration, type ICruiseResult } from 'dependency-cruiser';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('../../..', import.meta.url));
const config = createRequire(import.meta.url)(join(root, '.dependency-cruiser.cjs')) as IConfiguration;

/** Each file and what it imports. An import that should be refused is in `refused` below. */
const files: Record<string, string[]> = {
  // Workspace
  'packages/shared/src/index.ts': ['zod', './money'],
  'packages/shared/src/money.ts': [],
  'packages/shared/src/leaky.ts': ['drizzle-orm', 'node:fs', '@expenses/api-client'],
  'packages/shared/src/money.spec.ts': ['vitest', '@expenses/config/vitest/preset'],
  'packages/api-client/src/client.ts': ['@expenses/shared'],
  'packages/api-client/src/leaky.ts': ['next', '../../../apps/web/src/lib/api'],
  'packages/config/eslint/base.js': ['@expenses/shared'],
  'apps/mobile/src/lib/borrowed.ts': ['../../../web/src/lib/api'],

  // API
  'apps/api/src/app.module.ts': ['./modules/categories', './modules/expenses/expenses.service'],
  'apps/api/src/modules/categories/index.ts': ['./categories.service'],
  'apps/api/src/modules/categories/categories.service.ts': ['./categories.repository', '../expenses'],
  'apps/api/src/modules/categories/categories.repository.ts': ['../../infra/db/schema/index'],
  'apps/api/src/modules/categories/categories.listener.ts': ['../expenses/expenses.repository'],
  'apps/api/src/modules/categories/categories.controller.ts': [
    './categories.service',
    './categories.repository',
    '../../infra/db/client',
  ],
  'apps/api/src/modules/categories/other.service.ts': ['../../infra/db/schema/index'],
  'apps/api/src/modules/expenses/index.ts': ['./expenses.service'],
  'apps/api/src/modules/expenses/expenses.service.ts': ['./expenses.repository'],
  'apps/api/src/modules/expenses/expenses.repository.ts': ['../../infra/db/client'],
  'apps/api/src/modules/expenses/domain/dates.ts': [],
  'apps/api/src/modules/expenses/domain/totals.ts': [
    '@expenses/shared',
    './dates',
    'drizzle-orm',
    'node:fs',
    '../expenses.service',
  ],
  'apps/api/src/modules/expenses/domain/totals.spec.ts': ['vitest', './totals'],
  'apps/api/src/modules/ai/provider/gemini.ts': ['@google/genai'],
  'apps/api/src/modules/files/files.service.ts': ['@google/genai', '@aws-sdk/client-s3'],
  'apps/api/src/common/errors/leaky.ts': ['../../infra/db/client', '../../modules/expenses'],
  'apps/api/src/common/typo.ts': ['./missing'],
  'apps/api/src/infra/db/client.ts': ['./schema/index'],
  'apps/api/src/infra/db/schema/index.ts': [],
  'apps/api/src/infra/db/leaky.ts': ['../../modules/expenses'],
  'apps/api/src/infra/storage/s3.ts': ['@aws-sdk/client-s3'],
  'apps/api/src/infra/queue/a.ts': ['./b'],
  'apps/api/src/infra/queue/b.ts': ['./a'],

  // Web
  'apps/web/src/lib/api.ts': ['@expenses/api-client'],
  'apps/web/src/server/session.ts': ['server-only'],
  'apps/web/src/server/unmarked.ts': [],
  'apps/web/src/app/api/route.ts': ['../../server/session'],
  'apps/web/src/features/tags/index.ts': [],
  'apps/web/src/features/expenses/list.ts': [],
  'apps/web/src/features/auth/form.ts': ['../tags', '../expenses/list', '../../server/session'],
  // Through the `@/` alias that the web app's tsconfig.json defines.
  'apps/web/src/features/auth/aliased.ts': [
    '@/server/session',
    '@/features/expenses/list',
    '@/features/tags',
  ],

  // Mobile
  'apps/mobile/src/db/client.ts': [],
  'apps/mobile/src/sync/engine.ts': ['../db/client'],
  'apps/mobile/src/features/expenses/expenses.repository.ts': ['../../db/client'],
  'apps/mobile/src/features/expenses/screen.ts': ['../../db/client'],
};

/** Stand-ins, so that the imports above resolve as installed packages do. */
const installed = [
  'zod',
  'drizzle-orm',
  'vitest',
  'next',
  'server-only',
  '@google/genai',
  '@aws-sdk/client-s3',
];

const api = 'apps/api/src';
const categories = `${api}/modules/categories`;
const expenses = `${api}/modules/expenses`;
const module = (name: string) => `node_modules/${name}/index.js`;

/** Every violation expected, as rule, importer and imported. */
const refused: [string, string, string][] = [
  ['shared-only-zod', 'packages/shared/src/leaky.ts', module('drizzle-orm')],
  ['shared-only-zod', 'packages/shared/src/leaky.ts', 'fs'],
  ['shared-only-zod', 'packages/shared/src/leaky.ts', '@expenses/api-client'],
  [
    'package-tests-stay-in-the-package',
    'packages/shared/src/money.spec.ts',
    '@expenses/config/vitest/preset',
  ],
  ['api-client-only-shared', 'packages/api-client/src/leaky.ts', module('next')],
  ['api-client-only-shared', 'packages/api-client/src/leaky.ts', 'apps/web/src/lib/api.ts'],
  ['packages-no-apps', 'packages/api-client/src/leaky.ts', 'apps/web/src/lib/api.ts'],
  ['config-no-runtime-packages', 'packages/config/eslint/base.js', '@expenses/shared'],
  ['no-cross-app', 'apps/mobile/src/lib/borrowed.ts', 'apps/web/src/lib/api.ts'],

  ['modules-through-index', `${api}/app.module.ts`, `${expenses}/expenses.service.ts`],
  ['no-cross-module-internals', `${categories}/categories.listener.ts`, `${expenses}/expenses.repository.ts`],
  [
    'controllers-no-repositories',
    `${categories}/categories.controller.ts`,
    `${categories}/categories.repository.ts`,
  ],
  ['controllers-no-repositories', `${categories}/categories.controller.ts`, `${api}/infra/db/client.ts`],
  ['schema-only-in-repositories', `${categories}/other.service.ts`, `${api}/infra/db/schema/index.ts`],
  ['pure-domain', `${expenses}/domain/totals.ts`, module('drizzle-orm')],
  ['pure-domain', `${expenses}/domain/totals.ts`, 'fs'],
  ['pure-domain', `${expenses}/domain/totals.ts`, `${expenses}/expenses.service.ts`],
  ['llm-sdk-isolated', `${api}/modules/files/files.service.ts`, module('@google/genai')],
  ['s3-sdk-isolated', `${api}/modules/files/files.service.ts`, module('@aws-sdk/client-s3')],
  ['common-is-leaf', `${api}/common/errors/leaky.ts`, `${api}/infra/db/client.ts`],
  ['common-is-leaf', `${api}/common/errors/leaky.ts`, `${expenses}/index.ts`],
  ['not-to-unresolvable', `${api}/common/typo.ts`, './missing'],
  ['infra-no-modules', `${api}/infra/db/leaky.ts`, `${expenses}/index.ts`],
  // A cycle is reported once.
  ['no-circular', `${api}/infra/queue/a.ts`, `${api}/infra/queue/b.ts`],

  ['web-server-only', 'apps/web/src/server/unmarked.ts', 'apps/web/src/server/unmarked.ts'],
  ['web-server-used-by-the-server', 'apps/web/src/features/auth/form.ts', 'apps/web/src/server/session.ts'],
  ['web-features-isolated', 'apps/web/src/features/auth/form.ts', 'apps/web/src/features/expenses/list.ts'],
  [
    'web-server-used-by-the-server',
    'apps/web/src/features/auth/aliased.ts',
    'apps/web/src/server/session.ts',
  ],
  [
    'web-features-isolated',
    'apps/web/src/features/auth/aliased.ts',
    'apps/web/src/features/expenses/list.ts',
  ],
  ['mobile-db-access', 'apps/mobile/src/features/expenses/screen.ts', 'apps/mobile/src/db/client.ts'],
];

function write(base: string, path: string, content: string) {
  mkdirSync(dirname(join(base, path)), { recursive: true });
  writeFileSync(join(base, path), content);
}

let workspace: string;
let found: string[];

beforeAll(async () => {
  workspace = mkdtempSync(join(tmpdir(), 'dependency-rules-'));
  for (const [path, imports] of Object.entries(files)) {
    write(workspace, path, [...imports.map((name) => `import '${name}';`), 'export {};', ''].join('\n'));
  }
  write(
    workspace,
    'apps/web/tsconfig.json',
    JSON.stringify({ compilerOptions: { baseUrl: '.', paths: { '@/*': ['./src/*'] } } }),
  );
  for (const name of installed) {
    write(workspace, `node_modules/${name}/package.json`, JSON.stringify({ name, main: 'index.js' }));
    write(workspace, module(name), '');
  }

  const { output } = await cruise(
    ['apps', 'packages'],
    {
      ...config.options,
      tsConfig: { fileName: join(workspace, 'apps/web/tsconfig.json') },
      ruleSet: { forbidden: config.forbidden, required: config.required },
      validate: true,
      baseDir: workspace,
    },
    config.options?.enhancedResolveOptions,
  );
  found = (output as ICruiseResult).summary.violations.map(
    ({ rule, from, to }) => `${rule.name}: ${from} -> ${to}`,
  );
}, 60_000);

afterAll(() => {
  rmSync(workspace, { recursive: true, force: true });
});

describe('dependency rules', () => {
  it('refuses exactly the forbidden imports', () => {
    const expected = refused.map(([rule, from, to]) => `${rule}: ${from} -> ${to}`);

    expect([...new Set(found)].sort()).toEqual(expected.sort());
  });

  it('has every rule that docs/ARCHITECTURE.md names', () => {
    const architecture = readFileSync(join(root, 'docs/ARCHITECTURE.md'), 'utf8');
    const rules = architecture.slice(
      architecture.indexOf('## 2. Dependency rules'),
      architecture.indexOf('## 3. Data model'),
    );
    const documented = [...rules.matchAll(/^\| `([a-z0-9-]+)` \|/gm)].map(([, name]) => name);
    const configured = [...(config.forbidden ?? []), ...(config.required ?? [])].map(({ name }) => name);

    expect(documented.length).toBeGreaterThan(10);
    // About what code does with an import, so ESLint checks it.
    expect(documented.filter((name) => !configured.includes(name))).toEqual(['clients-use-api-client']);
  });
});
