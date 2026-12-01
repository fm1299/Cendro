// The dependency rules of docs/ARCHITECTURE.md §2, checked by `pnpm deps:check`. Each rule here is proven to
// fire in packages/config/test/dependency-rules.spec.ts.
//
// Two rules there are about how code is used rather than what it imports, so ESLint checks them (see
// eslint.config.js): who may write to a table, and that web and mobile don't `fetch` the API themselves.

/** A workspace package, as a built file or, when it isn't built, as the name it was imported by. */
const workspace = (...names) => `^(packages/(${names.join('|')})/|@expenses/(${names.join('|')})(/|$))`;

/** An npm package, installed or not. */
const npm = (name) => `(^|node_modules/)${name}(/|$)`;

/** Any app, by path or by name. */
const ANY_APP = '^(apps/|@expenses/(api|web|mobile)(/|$))';

const SPEC = '\\.(spec|test)\\.tsx?$';

const API = '^apps/api/src/';
const MODULES = `${API}modules/`;
const MODULE_INDEX = `${MODULES}[^/]+/index\\.ts$`;

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    // Workspace
    {
      name: 'shared-only-zod',
      severity: 'error',
      from: { path: '^packages/shared/src/', pathNot: SPEC },
      to: { pathNot: ['^packages/shared/src/', npm('zod')] },
    },
    {
      name: 'api-client-only-shared',
      severity: 'error',
      from: { path: '^packages/api-client/src/', pathNot: SPEC },
      to: { pathNot: ['^packages/api-client/src/', workspace('shared')] },
    },
    {
      name: 'package-tests-stay-in-the-package',
      severity: 'error',
      comment: 'Tests may use test tools, but not reach into the rest of the workspace.',
      from: { path: `^packages/(shared|api-client)/src/.*${SPEC}` },
      to: { path: [ANY_APP, workspace('config')] },
    },
    {
      name: 'config-no-runtime-packages',
      severity: 'error',
      from: { path: '^packages/config/' },
      to: { path: [ANY_APP, workspace('shared', 'api-client')] },
    },
    {
      name: 'packages-no-apps',
      severity: 'error',
      from: { path: '^packages/' },
      to: { path: ANY_APP },
    },
    {
      name: 'no-cross-app',
      severity: 'error',
      from: { path: '^apps/([^/]+)/' },
      to: { path: ANY_APP, pathNot: '^(apps/$1/|@expenses/$1(/|$))' },
    },

    // API layers
    {
      name: 'no-cross-module-internals',
      severity: 'error',
      comment: 'Import another module through its index.ts.',
      from: { path: `${MODULES}([^/]+)/` },
      to: { path: MODULES, pathNot: [`${MODULES}$1/`, MODULE_INDEX] },
    },
    {
      name: 'modules-through-index',
      severity: 'error',
      comment: 'Code outside the modules imports them through their index.ts too.',
      from: { path: API, pathNot: MODULES },
      to: { path: MODULES, pathNot: MODULE_INDEX },
    },
    {
      name: 'controllers-no-repositories',
      severity: 'error',
      from: { path: `${API}.*\\.controller\\.ts$` },
      to: { path: ['\\.repository\\.ts$', `${API}infra/db/`] },
    },
    {
      name: 'schema-only-in-repositories',
      severity: 'error',
      from: { path: API, pathNot: ['\\.repository\\.ts$', `${API}infra/db/`] },
      to: { path: `${API}infra/db/schema/` },
    },
    {
      name: 'pure-domain',
      severity: 'error',
      comment: 'Domain code imports only @expenses/shared and the domain files beside it.',
      from: { path: `${MODULES}([^/]+)/domain/`, pathNot: SPEC },
      to: { pathNot: [`${MODULES}$1/domain/`, workspace('shared')] },
    },
    {
      name: 'common-is-leaf',
      severity: 'error',
      from: { path: `${API}common/` },
      to: { path: `${API}(modules|infra)/` },
    },
    {
      name: 'infra-no-modules',
      severity: 'error',
      from: { path: `${API}infra/` },
      to: { path: MODULES },
    },
    {
      name: 'llm-sdk-isolated',
      severity: 'error',
      from: { pathNot: `${MODULES}ai/provider/` },
      to: { path: npm('@google/genai') },
    },
    {
      name: 's3-sdk-isolated',
      severity: 'error',
      from: { pathNot: [`${API}infra/storage/`, '^apps/api/test/'] },
      to: { path: npm('@aws-sdk/[^/]+') },
    },
    {
      name: 'no-circular',
      severity: 'error',
      from: {},
      to: { circular: true },
    },

    // Web and mobile
    {
      name: 'web-server-used-by-the-server',
      severity: 'error',
      from: {
        path: '^apps/web/',
        pathNot: ['^apps/web/src/(server|app)/', '^apps/web/src/(middleware|proxy)\\.ts$'],
      },
      to: { path: '^apps/web/src/server/' },
    },
    {
      name: 'web-features-isolated',
      severity: 'error',
      from: { path: '^apps/web/src/features/([^/]+)/' },
      to: {
        path: '^apps/web/src/features/',
        pathNot: ['^apps/web/src/features/$1/', '^apps/web/src/features/[^/]+/index\\.tsx?$'],
      },
    },
    {
      name: 'mobile-db-access',
      severity: 'error',
      from: {
        path: '^apps/mobile/',
        pathNot: [
          '^apps/mobile/src/(db|sync)/',
          '^apps/mobile/src/features/[^/]+/[^/]+\\.repository\\.ts$',
          SPEC,
        ],
      },
      to: { path: '^apps/mobile/src/db/' },
    },

    // An import nothing can resolve is one that no rule above can see.
    {
      name: 'not-to-unresolvable',
      severity: 'error',
      from: {},
      // Workspace packages resolve to their build output, which needn't exist for the rules to apply.
      to: { couldNotResolve: true, pathNot: '^@expenses/' },
    },
  ],
  required: [
    {
      name: 'web-server-only',
      severity: 'error',
      comment: "Importing `server-only` makes the build fail if the code reaches the browser's bundle.",
      module: { path: '^apps/web/src/server/', pathNot: SPEC },
      to: { path: npm('server-only') },
    },
  ],
  options: {
    // Type-only imports are dependencies too.
    tsPreCompilationDeps: true,
    // Resolves the web app's `@/` imports. Nothing else in the workspace uses a path alias.
    tsConfig: { fileName: 'apps/web/tsconfig.json' },
    doNotFollow: { path: '(^|/)(node_modules|dist)(/|$)' },
    exclude: { path: '(^|/)(coverage|\\.turbo|\\.next|\\.expo)(/|$)' },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
    },
  },
};
