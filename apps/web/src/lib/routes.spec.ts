import { describe, expect, it } from 'vitest';

import { isAppPath, isGuestOnlyPath, loginPathFor, safeRedirectPath } from './routes';

describe('isAppPath', () => {
  it.each(['/dashboard', '/expenses', '/expenses/new', '/expenses/0193abc', '/categories', '/settings'])(
    'treats %s as needing a session',
    (path) => {
      expect(isAppPath(path)).toBe(true);
    },
  );

  it.each(['/', '/login', '/register', '/expensesfoo', '/api/expenses', '/dashboards'])(
    'treats %s as open',
    (path) => {
      expect(isAppPath(path)).toBe(false);
    },
  );
});

describe('isGuestOnlyPath', () => {
  it('is the home page and the sign-in pages only', () => {
    expect(['/', '/login', '/register', '/forgot-password', '/dashboard'].filter(isGuestOnlyPath)).toEqual([
      '/',
      '/login',
      '/register',
    ]);
  });
});

describe('safeRedirectPath', () => {
  it.each([
    ['/expenses', '/expenses'],
    ['/expenses?from=2026-06-01&categoryId=a', '/expenses?from=2026-06-01&categoryId=a'],
    ['/expenses/new', '/expenses/new'],
    ['/settings', '/settings'],
  ])('keeps the page %s', (next, expected) => {
    expect(safeRedirectPath(next)).toBe(expected);
  });

  it.each([
    ['nothing', undefined],
    ['null', null],
    ['an empty string', ''],
    ['another site', 'https://evil.example.com/expenses'],
    ['a protocol-relative address', '//evil.example.com/expenses'],
    ['a backslash trick', '/\\evil.example.com'],
    ['a page that is not part of the app', '/login'],
    ['a script', 'javascript:alert(1)'],
    ['a relative path', 'expenses'],
    ['the API', '/api/me'],
  ])('falls back to the dashboard for %s', (_name, next) => {
    expect(safeRedirectPath(next)).toBe('/dashboard');
  });

  it('takes another fallback', () => {
    expect(safeRedirectPath('//evil.example.com', '/expenses')).toBe('/expenses');
  });
});

describe('loginPathFor', () => {
  it('keeps the destination in the query', () => {
    expect(loginPathFor('/expenses?from=2026-06-01')).toBe('/login?next=%2Fexpenses%3Ffrom%3D2026-06-01');
  });
});
