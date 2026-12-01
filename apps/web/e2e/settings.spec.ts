import { readFile } from 'node:fs/promises';

import { createExpenseViaApi, createTagViaApi, registerViaApi } from './support/api';
import { type Account, expect, newAccount, test } from './support/fixtures';
import { openForm } from './support/session';

let account: Account;

test.beforeEach(async ({ context }) => {
  account = newAccount();
  await registerViaApi(context.request, account);
});

test('changes the time zone, which decides the day a new expense starts on', async ({ page }) => {
  await page.goto('/settings');
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
  await expect(page.getByLabel('Time zone', { exact: true })).toHaveValue('Europe/Madrid');

  await page.getByLabel('Time zone', { exact: true }).selectOption('Pacific/Kiritimati');
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(page.getByText('Settings saved')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Time zone', { exact: true })).toHaveValue('Pacific/Kiritimati');

  await page.goto('/expenses/new');
  const kiritimatiToday = new Date().toLocaleDateString('sv-SE', { timeZone: 'Pacific/Kiritimati' });
  await expect(page.getByLabel('Date')).toHaveValue(kiritimatiToday);
});

test('changes the default currency, and the alerts', async ({ page, context }) => {
  await createExpenseViaApi(context.request, { amountMinor: 1000, occurredOn: '2026-06-10' });
  await page.goto('/settings');

  await expect(page.getByLabel('Budget alerts (% of the budget)')).toHaveValue('80, 100');
  await page.getByLabel('Default currency').selectOption('USD');
  await expect(
    page.getByText('Expenses you already entered keep the currency they were converted to.'),
  ).toBeVisible();
  await page.getByLabel('Budget alerts (% of the budget)').fill('50 90 100');
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(page.getByText('Settings saved')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Default currency')).toHaveValue('USD');
  await expect(page.getByLabel('Budget alerts (% of the budget)')).toHaveValue('50, 90, 100');

  // What was entered before keeps its currency, and the list still reads it.
  await page.goto('/expenses');
  await expect(page.getByTestId('expense-row').first()).toContainText('€10.00');
});

test('says what is wrong with the alerts before sending anything', async ({ page }) => {
  await page.goto('/settings');

  await page.getByLabel('Budget alerts (% of the budget)').fill('eighty');
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(page.getByText('Enter whole percentages separated by commas, such as 80, 100.')).toBeVisible();

  await page.getByLabel('Budget alerts (% of the budget)').fill('80, 80');
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(page.getByText('This is not valid.')).toBeVisible();
});

test('only offers to save once something has changed', async ({ page }) => {
  await page.goto('/settings');
  await expect(page.getByLabel('Default currency')).toBeVisible();

  await expect(page.getByRole('button', { name: 'Save' })).toBeDisabled();

  await page.getByLabel('Budget alerts (% of the budget)').fill('70');

  await expect(page.getByRole('button', { name: 'Save' })).toBeEnabled();
});

test('downloads a copy of the data', async ({ page, context }) => {
  await createTagViaApi(context.request, 'trip');
  await createExpenseViaApi(context.request, { merchant: 'Hotel', amountMinor: 8000 });
  await page.goto('/settings');

  const saving = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Download my data' }).click();
  const file = await saving;

  expect(file.suggestedFilename()).toBe('expenses-data.json');
  const data = JSON.parse(await readFile(await file.path(), 'utf8')) as {
    user: { email: string };
    categories: unknown[];
    tags: { name: string }[];
    expenses: { merchant: string }[];
  };
  expect(data.user.email).toBe(account.email);
  expect(data.categories).toHaveLength(12);
  expect(data.tags.map(({ name }) => name)).toEqual(['trip']);
  expect(data.expenses.map(({ merchant }) => merchant)).toEqual(['Hotel']);
});

test.describe('deleting the account', () => {
  test('is refused with a wrong password, and the account stays', async ({ page }) => {
    await page.goto('/settings');

    await page.getByRole('button', { name: 'Delete my account' }).click();
    const dialog = page.getByRole('dialog', { name: 'Delete your account?' });
    await dialog.getByLabel('Password').fill('not the password!');
    await dialog.getByRole('button', { name: 'Delete everything' }).click();

    await expect(dialog.getByRole('alert')).toHaveText('The email or password is not correct.');
    await expect(page).toHaveURL(/\/settings$/);
    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
  });

  test('asks for the password', async ({ page }) => {
    await page.goto('/settings');

    await page.getByRole('button', { name: 'Delete my account' }).click();
    const dialog = page.getByRole('dialog', { name: 'Delete your account?' });
    await dialog.getByRole('button', { name: 'Delete everything' }).click();

    await expect(dialog.getByText('This field is required.')).toBeVisible();
  });

  test('removes the account and sends the user to the sign-in page, where it can no longer be used', async ({
    page,
    context,
  }) => {
    await createExpenseViaApi(context.request, { merchant: 'Kiosk' });
    await page.goto('/settings');

    await page.getByRole('button', { name: 'Delete my account' }).click();
    const dialog = page.getByRole('dialog', { name: 'Delete your account?' });
    await dialog.getByLabel('Password').fill(account.password);
    await dialog.getByRole('button', { name: 'Delete everything' }).click();

    await expect(page).toHaveURL(/\/login$/);
    expect((await context.cookies()).filter((cookie) => cookie.name.startsWith('__Host-'))).toEqual([]);

    await page.goto('/settings');
    await expect(page).toHaveURL(/\/login\?next=%2Fsettings$/);
    await openForm(page, '/login');
    await page.getByLabel('Email').fill(account.email);
    await page.getByLabel('Password').fill(account.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('main').getByRole('alert')).toHaveText(
      'The email or password is not correct.',
    );
  });
});
