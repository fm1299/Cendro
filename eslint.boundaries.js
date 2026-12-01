/**
 * The rules of docs/ARCHITECTURE.md §2 that are about what code does with an import, which
 * `.dependency-cruiser.cjs` can't see.
 */

/** The tables each module writes, by their names in the schema. It mirrors §3.2. */
export const tableOwners = {
  auth: ['refreshTokens', 'passwordResetTokens', 'oauthAccounts'],
  users: ['users', 'userSyncState', 'pushTokens'],
  categories: ['categories', 'defaultCategories'],
  tags: ['tags'],
  expenses: ['expenses', 'expenseTags'],
  budgets: ['budgets', 'budgetAlertsSent'],
  recurring: ['recurringRules'],
  fx: ['fxRates'],
  sync: ['syncOperations'],
  files: ['receipts'],
  ai: ['aiRequestLogs', 'merchantCategoryRules', 'categorySuggestionEvents', 'insights'],
};

const allTables = Object.values(tableOwners).flat();

/** Refuses writing any table but `own`. It reads Drizzle calls, so raw SQL is left to review. */
function writesOnly(own) {
  const others = allTables.filter((table) => !own.includes(table)).join('|');
  const write = 'CallExpression[callee.property.name=/^(insert|update|delete)$/]';
  const message = 'Only the module that owns a table writes to it (ARCHITECTURE §3.2). Call its service.';
  return [
    'error',
    // Repeated from the base config, because a rule's options replace each other.
    { selector: 'ExportDefaultDeclaration', message: 'Use named exports.' },
    { selector: `${write}[arguments.0.name=/^(${others})$/]`, message },
    { selector: `${write}[arguments.0.property.name=/^(${others})$/]`, message },
  ];
}

const tableOwnership = [
  {
    files: ['apps/api/src/**/*.ts'],
    // `infra/db` holds the migrations, seeds and helpers that every module's writes go through.
    ignores: ['apps/api/src/infra/db/**'],
    rules: { 'no-restricted-syntax': writesOnly([]) },
  },
  ...Object.entries(tableOwners).map(([module, own]) => ({
    files: [`apps/api/src/modules/${module}/**/*.ts`],
    rules: { 'no-restricted-syntax': writesOnly(own) },
  })),
];

const apiClientMessage = 'Call the API through @expenses/api-client (ARCHITECTURE §2.3).';

/** `clients-use-api-client`. The web app's server is the exception: it is the proxy to the API. */
const clientsUseApiClient = {
  files: ['apps/web/src/**/*.{ts,tsx}', 'apps/mobile/{app,src}/**/*.{ts,tsx}'],
  ignores: ['apps/web/src/server/**', '**/*.spec.{ts,tsx}'],
  rules: {
    'no-restricted-globals': ['error', { name: 'fetch', message: apiClientMessage }],
    'no-restricted-properties': [
      'error',
      ...['window', 'globalThis', 'self'].map((object) => ({
        object,
        property: 'fetch',
        message: apiClientMessage,
      })),
    ],
  },
};

export const boundaries = [...tableOwnership, clientsUseApiClient];
