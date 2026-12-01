import type { Page } from '@playwright/test';

import { createExpenseViaApi, registerViaApi, updateExpenseViaApi } from './support/api';
import { expect, newAccount, test } from './support/fixtures';

test.beforeEach(async ({ context }) => {
  await registerViaApi(context.request, newAccount());
});

const rows = (page: Page) => page.getByTestId('expense-row');

async function openNewExpense(page: Page) {
  await page.goto('/expenses/new');
  await expect(page.getByRole('heading', { level: 1, name: 'New expense' })).toBeVisible();
  await expect(page.getByLabel('Amount')).toBeVisible();
}

test('creates an expense and shows it in the list', async ({ page }) => {
  await openNewExpense(page);

  await page.getByLabel('Amount').fill('12.3');
  await page.getByLabel('Date').fill('2026-06-14');
  await page.getByLabel('Merchant').fill('Corner Cafe');
  await page.getByLabel('Category').selectOption({ label: 'Dining out' });
  await page.getByLabel('Note').fill('Breakfast');
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(page).toHaveURL(/\/expenses$/);
  await expect(page.getByText('Expense added')).toBeVisible();
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText('Corner Cafe');
  await expect(rows(page).first()).toContainText('€12.30');
  await expect(rows(page).first()).toContainText('Dining out');
  await expect(rows(page).first()).toContainText('Breakfast');
  await expect(rows(page).first()).toContainText('Jun 14, 2026');
});

test('creates one expense when the button is clicked twice', async ({ page }) => {
  await openNewExpense(page);
  await page.getByLabel('Amount').fill('7');
  await page.getByLabel('Merchant').fill('Kiosk');

  await page.getByRole('button', { name: 'Save' }).dblclick();

  await expect(page).toHaveURL(/\/expenses$/);
  await expect(rows(page)).toHaveCount(1);
  // Whatever the second click did, nothing arrives later.
  await page.waitForTimeout(500);
  await page.reload();
  await expect(rows(page)).toHaveCount(1);
});

test('asks for what is missing before sending anything', async ({ page }) => {
  await openNewExpense(page);

  await page.getByRole('button', { name: 'Save' }).click();

  await expect(page.getByText('This field is required.')).toBeVisible();
  await expect(page).toHaveURL(/\/expenses\/new$/);
});

test('refuses decimals in a currency that has none', async ({ page }) => {
  await openNewExpense(page);

  await page.getByLabel('Currency').selectOption('JPY');
  await page.getByLabel('Amount').fill('12.5');
  await page.getByLabel('Exchange rate').fill('0.006');
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(page.getByText('This currency does not allow that many decimals.')).toBeVisible();
  await expect(page).toHaveURL(/\/expenses\/new$/);

  await page.getByLabel('Amount').fill('1250');
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(page).toHaveURL(/\/expenses$/);
  await expect(rows(page).first()).toContainText('¥1,250');
});

test('takes an amount in another currency with its rate, and shows what it comes to', async ({ page }) => {
  await openNewExpense(page);

  await page.getByLabel('Currency').selectOption('USD');
  await page.getByLabel('Amount').fill('10');
  await page.getByLabel('Merchant').fill('Hotel');
  await page.getByLabel('Exchange rate').fill('0.9');
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(page).toHaveURL(/\/expenses$/);
  await expect(rows(page).first()).toContainText('$10.00');
  await expect(rows(page).first()).toContainText('≈ €9.00');
});

test('says an exchange rate is needed when the server knows none', async ({ page }) => {
  await openNewExpense(page);

  await page.getByLabel('Currency').selectOption('USD');
  await page.getByLabel('Amount').fill('10');
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(
    page.getByText('There is no exchange rate for that currency and date. Enter the rate yourself.').first(),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/expenses\/new$/);
});

test('edits an expense', async ({ page, context }) => {
  await createExpenseViaApi(context.request, {
    amountMinor: 450,
    merchant: 'Cafe',
    occurredOn: '2026-06-14',
  });
  await page.goto('/expenses');

  await rows(page).first().getByRole('link', { name: 'Cafe', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Edit expense' })).toBeVisible();
  await expect(page.getByLabel('Amount')).toHaveValue('4.50');
  await page.getByLabel('Amount').fill('20');
  await page.getByLabel('Merchant').fill('Cafe Central');
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(page).toHaveURL(/\/expenses$/);
  await expect(page.getByText('Expense saved')).toBeVisible();
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText('Cafe Central');
  await expect(rows(page).first()).toContainText('€20.00');
});

test('deletes an expense from the list after asking', async ({ page, context }) => {
  await createExpenseViaApi(context.request, { merchant: 'Kiosk' });
  await createExpenseViaApi(context.request, { merchant: 'Bakery', occurredOn: '2026-06-10' });
  await page.goto('/expenses');
  await expect(rows(page)).toHaveCount(2);

  await page.getByRole('button', { name: 'Delete Kiosk' }).click();
  await expect(page.getByRole('dialog')).toContainText('Kiosk for €10.00 will be removed.');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(rows(page)).toHaveCount(2);

  await page.getByRole('button', { name: 'Delete Kiosk' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();

  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText('Bakery');
  await expect(page.getByText('Expense deleted')).toBeVisible();
});

test('deletes an expense from its own page', async ({ page, context }) => {
  const { id } = await createExpenseViaApi(context.request, { merchant: 'Kiosk' });
  await page.goto(`/expenses/${id}`);

  await page.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();

  await expect(page).toHaveURL(/\/expenses$/);
  await expect(page.getByText('No expenses yet.')).toBeVisible();
});

test('says an expense was changed elsewhere, and lets the user start again from the latest version', async ({
  page,
  context,
}) => {
  const { id, version } = await createExpenseViaApi(context.request, { amountMinor: 1000, merchant: 'Cafe' });
  await page.goto(`/expenses/${id}`);
  await expect(page.getByLabel('Amount')).toHaveValue('10.00');

  // Another device changes it while this page is open.
  await updateExpenseViaApi(context.request, id, { amountMinor: 3000, expectedVersion: version });

  await page.getByLabel('Amount').fill('15');
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(page.getByRole('main').getByRole('alert')).toContainText(
    'This was changed somewhere else. Reload to see the latest version, then make your change again.',
  );
  await expect(page).toHaveURL(/\/expenses\/[0-9a-f-]+$/);

  await page.getByRole('button', { name: 'Load the latest version' }).click();
  await expect(page.getByLabel('Amount')).toHaveValue('30.00');
  await page.getByLabel('Amount').fill('35');
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(page).toHaveURL(/\/expenses$/);
  await expect(rows(page).first()).toContainText('€35.00');
});

test('says an expense is gone when it does not exist', async ({ page }) => {
  await page.goto('/expenses/01890a5d-ac96-774b-bcce-b302099a8057');

  await expect(page.getByRole('main').getByRole('alert')).toContainText('We could not find that.');
});
