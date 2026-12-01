import type { BrowserContext } from '@playwright/test';

import { createExpenseViaApi, listCategories, registerViaApi } from './support/api';
import { expect, newAccount, test } from './support/fixtures';

/** Today as the user, who lives in Madrid, counts it. */
const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' });

test.beforeEach(async ({ context }) => {
  await registerViaApi(context.request, newAccount());
});

/**
 * June 2026, in EUR: 80.00 on groceries (two expenses), 30.00 on transport, 5.50 without a category.
 * Around it: 99.00 on the last day of May, 1.00 on the first day of July, and one expense that was deleted.
 */
async function seedJune(context: BrowserContext) {
  const categories = await listCategories(context.request);
  const id = (key: string) => categories.find(({ defaultKey }) => defaultKey === key)?.id;
  await createExpenseViaApi(context.request, {
    amountMinor: 5000,
    occurredOn: '2026-06-02',
    categoryId: id('groceries'),
  });
  await createExpenseViaApi(context.request, {
    amountMinor: 3000,
    occurredOn: '2026-06-30',
    categoryId: id('groceries'),
  });
  await createExpenseViaApi(context.request, {
    amountMinor: 3000,
    occurredOn: '2026-06-15',
    categoryId: id('transport'),
  });
  await createExpenseViaApi(context.request, { amountMinor: 550, occurredOn: '2026-06-20' });
  await createExpenseViaApi(context.request, {
    amountMinor: 9900,
    occurredOn: '2026-05-31',
    categoryId: id('groceries'),
  });
  await createExpenseViaApi(context.request, { amountMinor: 100, occurredOn: '2026-07-01' });
  const deleted = await createExpenseViaApi(context.request, {
    amountMinor: 70000,
    occurredOn: '2026-06-10',
  });
  const response = await context.request.delete(`/api/expenses/${deleted.id}`, {
    headers: { origin: 'http://localhost:3000', 'x-requested-with': 'fetch' },
  });
  expect(response.status()).toBe(204);
}

test('shows the total of the month, and what each category came to', async ({ page, context }) => {
  await seedJune(context);

  await page.goto('/dashboard?month=2026-06');

  await expect(page.getByTestId('month-name')).toHaveText('June 2026');
  await expect(page.getByTestId('month-total')).toHaveText('€115.50');
  await expect(page.getByTestId('month-count')).toHaveText('4');
  await expect(page.getByText('Groceries', { exact: true }).first()).toBeVisible();

  const rows = page.getByTestId('breakdown-row');
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText('Groceries');
  await expect(rows.nth(0)).toContainText('€80.00');
  await expect(rows.nth(0)).toContainText('69.3%');
  await expect(rows.nth(1)).toContainText('Transport');
  await expect(rows.nth(1)).toContainText('€30.00');
  await expect(rows.nth(1)).toContainText('26.0%');
  await expect(rows.nth(2)).toContainText('Uncategorized');
  await expect(rows.nth(2)).toContainText('€5.50');
  await expect(rows.nth(2)).toContainText('4.8%');
});

test('draws the ring, and leaves it out of what a screen reader reads', async ({ page, context }) => {
  await seedJune(context);

  await page.goto('/dashboard?month=2026-06');

  const chart = page.getByTestId('breakdown-chart');
  await expect(chart.locator('.recharts-pie-sector')).toHaveCount(3);
  await expect(chart).toHaveAttribute('aria-hidden', 'true');
  await expect(page.getByRole('table', { name: /Spending by category/ })).toBeVisible();
});

test('names the biggest category in the cards', async ({ page, context }) => {
  await seedJune(context);

  await page.goto('/dashboard?month=2026-06');

  const biggest = page.locator('[data-slot="card"]').filter({ hasText: 'Biggest category' });
  await expect(biggest).toContainText('Groceries');
  await expect(biggest).toContainText('€80.00');
  await expect(biggest).toContainText('69.3% of the total');
});

test('moves between months', async ({ page, context }) => {
  await seedJune(context);
  await page.goto('/dashboard?month=2026-06');
  await expect(page.getByTestId('month-total')).toHaveText('€115.50');

  await page.getByRole('link', { name: 'Previous month' }).click();

  await expect(page.getByTestId('month-name')).toHaveText('May 2026');
  await expect(page.getByTestId('month-total')).toHaveText('€99.00');
  await expect(page).toHaveURL(/month=2026-05/);

  await page.getByRole('link', { name: 'Next month' }).click();

  await expect(page.getByTestId('month-name')).toHaveText('June 2026');
  await expect(page.getByTestId('month-total')).toHaveText('€115.50');
});

test('says so when a month has no spending', async ({ page }) => {
  await page.goto('/dashboard?month=2025-01');

  await expect(page.getByText('No expenses in January 2025.')).toBeVisible();
  await expect(page.getByTestId('month-total')).toHaveText('€0.00');
  await expect(page.getByTestId('breakdown-row')).toHaveCount(0);
});

test('starts on the current month, which cannot be moved past', async ({ page, context }) => {
  await createExpenseViaApi(context.request, { amountMinor: 1234, occurredOn: today() });

  await page.goto('/dashboard');

  const month = today().slice(0, 7);
  await expect(page.getByTestId('month-total')).toHaveText('€12.34');
  await expect(page.getByTestId('month-name')).toContainText(month.slice(0, 4));
  await expect(page.getByRole('button', { name: 'Next month' })).toBeDisabled();
});

test('ignores a month in the address that is not one', async ({ page }) => {
  await page.goto('/dashboard?month=soon');

  await expect(page.getByTestId('month-total')).toHaveText('€0.00');
  await expect(page.getByTestId('month-name')).toContainText(today().slice(0, 4));
});

test('shows a new expense in the total as soon as it is saved', async ({ page }) => {
  await page.goto('/dashboard');
  await expect(page.getByTestId('month-total')).toHaveText('€0.00');

  await page.getByRole('link', { name: 'New expense' }).click();
  await page.getByLabel('Amount').fill('42.5');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page).toHaveURL(/\/expenses$/);

  await page.getByRole('link', { name: 'Dashboard' }).click();

  await expect(page.getByTestId('month-total')).toHaveText('€42.50');
  await expect(page.getByTestId('month-count')).toHaveText('1');
});
