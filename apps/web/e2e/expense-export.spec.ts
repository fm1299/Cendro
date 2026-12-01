import { readFile } from 'node:fs/promises';

import type { Page } from '@playwright/test';

import { createExpenseViaApi, listCategories, registerViaApi } from './support/api';
import { expect, newAccount, test } from './support/fixtures';

/** The byte order mark that opens a CSV file, written out so that it can be seen. */
const BOM = String.fromCharCode(0xfeff);

test.beforeEach(async ({ context }) => {
  await registerViaApi(context.request, newAccount());
});

/** Clicks “Export CSV” and gives what the browser saved. */
async function download(page: Page) {
  const saving = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Export CSV' }).click();
  const file = await saving;
  const path = await file.path();
  return { name: file.suggestedFilename(), text: await readFile(path, 'utf8') };
}

test('saves the expenses as a CSV file', async ({ page, context }) => {
  const categories = await listCategories(context.request);
  const dining = categories.find(({ defaultKey }) => defaultKey === 'dining')?.id;
  await createExpenseViaApi(context.request, {
    amountMinor: 450,
    merchant: 'Cafe',
    note: 'Breakfast',
    occurredOn: '2026-06-14',
    categoryId: dining,
  });
  await page.goto('/expenses');
  await expect(page.getByTestId('expense-row')).toHaveCount(1);

  const { name, text } = await download(page);

  expect(name).toBe('expenses.csv');
  const lines = text.replace(BOM, '').trimEnd().split('\r\n');
  expect(lines[0]).toBe(
    'id,date,amount,currency,amount_in_default_currency,default_currency,fx_rate,category,merchant,note,tags,source',
  );
  expect(lines).toHaveLength(2);
  expect(lines[1]).toMatch(
    /^[0-9a-f-]{36},2026-06-14,4\.50,EUR,4\.50,EUR,1,Dining out,Cafe,Breakfast,,manual$/,
  );
});

test('saves only what the filters show', async ({ page, context }) => {
  await createExpenseViaApi(context.request, { merchant: 'Kept', occurredOn: '2026-06-14' });
  await createExpenseViaApi(context.request, { merchant: 'Left out', occurredOn: '2026-05-01' });
  await page.goto('/expenses?from=2026-06-01&to=2026-06-30');
  await expect(page.getByTestId('expense-row')).toHaveCount(1);

  const { text } = await download(page);

  expect(text).toContain('Kept');
  expect(text).not.toContain('Left out');
});

test('keeps a merchant that looks like a formula from running in a spreadsheet', async ({
  page,
  context,
}) => {
  await createExpenseViaApi(context.request, { merchant: '=SUM(A1)' });
  await page.goto('/expenses');
  await expect(page.getByTestId('expense-row')).toHaveCount(1);

  const { text } = await download(page);

  expect(text).toContain(",'=SUM(A1),");
  expect(text).not.toContain(',=SUM(A1),');
});

test('saves a file with only the header when there is nothing to save', async ({ page }) => {
  await page.goto('/expenses');
  await expect(page.getByText('No expenses yet.')).toBeVisible();

  const { text } = await download(page);

  expect(text.replace(BOM, '').trimEnd().split('\r\n')).toHaveLength(1);
});
