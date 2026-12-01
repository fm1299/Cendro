import type { Page } from '@playwright/test';

import { createExpenseViaApi, listCategories, registerViaApi } from './support/api';
import { expect, newAccount, test } from './support/fixtures';

/**
 * A user with 30 expenses in EUR:
 * - 20 in Groceries, one a day from 2026-05-01, for 1.00 to 20.00,
 * - 10 in Transport, one a day from 2026-06-01, for 51.00 to 60.00.
 */
test.beforeEach(async ({ context }) => {
  await registerViaApi(context.request, newAccount());
  const categories = await listCategories(context.request);
  const byKey = (key: string) => categories.find(({ defaultKey }) => defaultKey === key)?.id;
  const day = (month: number, number: number) => `2026-0${month}-${String(number).padStart(2, '0')}`;

  const expenses = [
    ...Array.from({ length: 20 }, (_, index) => ({
      amountMinor: (index + 1) * 100,
      occurredOn: day(5, index + 1),
      merchant: `Market ${index + 1}`,
      categoryId: byKey('groceries'),
    })),
    ...Array.from({ length: 10 }, (_, index) => ({
      amountMinor: 5000 + (index + 1) * 100,
      occurredOn: day(6, index + 1),
      merchant: `Bus ${index + 1}`,
      categoryId: byKey('transport'),
    })),
  ];
  for (let start = 0; start < expenses.length; start += 10) {
    await Promise.all(
      expenses.slice(start, start + 10).map((body) => createExpenseViaApi(context.request, body)),
    );
  }
});

const rows = (page: Page) => page.getByTestId('expense-row');

async function openList(page: Page, query = '') {
  await page.goto(`/expenses${query}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Expenses' })).toBeVisible();
  // The form is built once the account is known, and starts empty or from the address.
  await expect(page.getByRole('form', { name: 'Filter expenses' })).toBeVisible();
}

test('shows the newest expenses first and pages through the rest with “Load more”', async ({ page }) => {
  await openList(page);

  await expect(rows(page)).toHaveCount(25);
  await expect(rows(page).first()).toContainText('Bus 10');
  await expect(rows(page).first()).toContainText('€60.00');
  await expect(page.getByText('25 expenses shown')).toBeVisible();

  await page.getByRole('button', { name: 'Load more' }).click();

  await expect(rows(page)).toHaveCount(30);
  await expect(rows(page).last()).toContainText('Market 1');
  await expect(page.getByText('30 expenses shown')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Load more' })).toBeHidden();
});

test('narrows the rows by date', async ({ page }) => {
  await openList(page);

  await page.getByLabel('From').fill('2026-06-03');
  await page.getByLabel('To').fill('2026-06-05');
  await page.getByRole('button', { name: 'Apply filters' }).click();

  await expect(rows(page)).toHaveCount(3);
  await expect(page).toHaveURL(/from=2026-06-03&to=2026-06-05/);
  await expect(rows(page).first()).toContainText('Bus 5');
  await expect(rows(page).last()).toContainText('Bus 3');
});

test('narrows the rows by category', async ({ page }) => {
  await openList(page);

  await page.getByLabel('Category').selectOption({ label: 'Groceries' });
  await page.getByRole('button', { name: 'Apply filters' }).click();

  await expect(rows(page)).toHaveCount(20);
  await expect(rows(page).first()).toContainText('Market 20');
  await expect(page.getByRole('button', { name: 'Load more' })).toBeHidden();

  await page.getByLabel('Category').selectOption({ label: 'Uncategorized' });
  await page.getByRole('button', { name: 'Apply filters' }).click();

  await expect(page.getByText('No expenses match these filters.')).toBeVisible();
});

test('narrows the rows by amount, which is typed in the default currency', async ({ page }) => {
  await openList(page);

  await page.getByLabel('Minimum amount (EUR)').fill('52');
  await page.getByLabel('Maximum amount (EUR)').fill('53.50');
  await page.getByRole('button', { name: 'Apply filters' }).click();

  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).first()).toContainText('€53.00');
  await expect(rows(page).last()).toContainText('€52.00');
  await expect(page).toHaveURL(/minAmount=5200&maxAmount=5350/);
});

test('searches the merchant by the start of a word', async ({ page }) => {
  await openList(page);

  await page.getByLabel('Search').fill('mark');
  await page.getByRole('button', { name: 'Apply filters' }).click();

  await expect(rows(page)).toHaveCount(20);
});

test('sorts by amount', async ({ page }) => {
  await openList(page);

  await page.getByLabel('Sort by').selectOption({ label: 'Lowest amount' });
  await page.getByRole('button', { name: 'Apply filters' }).click();

  await expect(rows(page).first()).toContainText('€1.00');
  await expect(page).toHaveURL(/sort=amount&order=asc/);
});

test('keeps the filters when the page is reloaded', async ({ page }) => {
  await openList(page);
  await page.getByLabel('Category').selectOption({ label: 'Transport' });
  await page.getByLabel('From').fill('2026-06-02');
  await page.getByLabel('Minimum amount (EUR)').fill('53');
  await page.getByRole('button', { name: 'Apply filters' }).click();
  await expect(rows(page)).toHaveCount(8);

  await page.reload();

  await expect(page.getByLabel('Category').locator('option:checked')).toHaveText('Transport');
  await expect(page.getByLabel('From')).toHaveValue('2026-06-02');
  await expect(page.getByLabel('Minimum amount (EUR)')).toHaveValue('53.00');
  await expect(rows(page)).toHaveCount(8);
});

test('clears the filters', async ({ page }) => {
  await openList(page, '?from=2026-06-01');
  await expect(rows(page)).toHaveCount(10);

  await page.getByRole('button', { name: 'Clear filters' }).click();

  await expect(rows(page)).toHaveCount(25);
  await expect(page).toHaveURL(/\/expenses$/);
});

test('says when the end date is before the start date, and does not ask the server', async ({ page }) => {
  await openList(page);

  await page.getByLabel('From').fill('2026-06-10');
  await page.getByLabel('To').fill('2026-06-01');
  await page.getByRole('button', { name: 'Apply filters' }).click();

  await expect(page.getByText('The end date must not be before the start date.')).toBeVisible();
  await expect(page).toHaveURL(/\/expenses$/);
});

test('ignores a filter in the address that is not valid and keeps the rest', async ({ page }) => {
  await openList(page, '?from=yesterday&to=2026-05-03');

  await expect(rows(page)).toHaveCount(3);
});

test('shows an expense in another currency with its converted amount', async ({ page, context }) => {
  await createExpenseViaApi(context.request, {
    amountMinor: 1000,
    currency: 'USD',
    fxRate: '0.9',
    occurredOn: '2026-07-01',
    merchant: 'Hotel',
  });

  await openList(page);

  await expect(rows(page).first()).toContainText('Hotel');
  await expect(rows(page).first()).toContainText('$10.00');
  await expect(rows(page).first()).toContainText('≈ €9.00');
});
