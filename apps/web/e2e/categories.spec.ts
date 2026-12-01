import type { Page } from '@playwright/test';

import { createCategoryViaApi, createExpenseViaApi, createTagViaApi, registerViaApi } from './support/api';
import { expect, newAccount, test } from './support/fixtures';

test.beforeEach(async ({ context }) => {
  await registerViaApi(context.request, newAccount());
});

const categoryRows = (page: Page) => page.getByTestId('category-row');

async function openCategories(page: Page) {
  await page.goto('/categories');
  await expect(page.getByRole('heading', { level: 1, name: 'Categories and tags' })).toBeVisible();
  await expect(categoryRows(page).first()).toBeVisible();
}

test.describe('categories', () => {
  test('starts with the default categories', async ({ page }) => {
    await openCategories(page);

    await expect(categoryRows(page)).toHaveCount(12);
    await expect(categoryRows(page).first()).toContainText('Dining out');
  });

  test('creates a category with a colour, and offers it on the expense form', async ({ page }) => {
    await openCategories(page);

    await page.getByRole('button', { name: 'New category' }).click();
    const dialog = page.getByRole('dialog', { name: 'New category' });
    await dialog.getByLabel('Name').fill('Pets');
    await dialog.getByRole('radio', { name: '#7C3AED' }).click();
    await expect(dialog.getByRole('radio', { name: '#7C3AED' })).toBeChecked();
    await dialog.getByRole('button', { name: 'Save' }).click();

    await expect(page.getByText('Category added')).toBeVisible();
    const row = categoryRows(page).filter({ hasText: 'Pets' });
    await expect(row).toBeVisible();
    await expect(row.locator('span[style]').first()).toHaveCSS('background-color', 'rgb(124, 58, 237)');
    await expect(categoryRows(page)).toHaveCount(13);

    await page.goto('/expenses/new');
    await expect(page.getByLabel('Category').locator('option', { hasText: 'Pets' })).toHaveCount(1);
  });

  test('renames a category', async ({ page }) => {
    await openCategories(page);

    await page.getByRole('button', { name: 'Edit Groceries' }).click();
    const dialog = page.getByRole('dialog', { name: 'Edit category' });
    await expect(dialog.getByLabel('Name')).toHaveValue('Groceries');
    await dialog.getByLabel('Name').fill('Food shopping');
    await dialog.getByRole('button', { name: 'Save' }).click();

    await expect(page.getByText('Category saved')).toBeVisible();
    await expect(categoryRows(page).filter({ hasText: 'Food shopping' })).toBeVisible();
    await expect(categoryRows(page).filter({ hasText: /^Groceries/ })).toHaveCount(0);
  });

  test('says a name is taken, whatever its case', async ({ page }) => {
    await openCategories(page);

    await page.getByRole('button', { name: 'New category' }).click();
    const dialog = page.getByRole('dialog', { name: 'New category' });
    await dialog.getByLabel('Name').fill('groceries');
    await dialog.getByRole('button', { name: 'Save' }).click();

    await expect(dialog.getByText('That name is already in use. Choose another.')).toBeVisible();
    await expect(dialog).toBeVisible();
  });

  test('asks for a name', async ({ page }) => {
    await openCategories(page);

    await page.getByRole('button', { name: 'New category' }).click();
    const dialog = page.getByRole('dialog', { name: 'New category' });
    await dialog.getByRole('button', { name: 'Save' }).click();

    await expect(dialog.getByText('This field is required.')).toBeVisible();
  });

  test('hides an archived category from the expense form but keeps it on expenses that have it', async ({
    page,
    context,
  }) => {
    const pets = await createCategoryViaApi(context.request, { name: 'Pets' });
    await createExpenseViaApi(context.request, { merchant: 'Vet', categoryId: pets.id });
    await openCategories(page);

    await page.getByRole('button', { name: 'Archive Pets' }).click();

    await expect(page.getByText('Pets archived.')).toBeVisible();
    await expect(page.getByRole('list', { name: 'Archived categories' })).toContainText('Pets');
    await expect(page.getByRole('list', { name: 'Archived categories' })).toContainText('Archived');
    await expect(page.getByRole('list', { name: 'Categories', exact: true })).not.toContainText('Pets');

    // Not offered for a new expense…
    await page.goto('/expenses/new');
    const choices = page.getByLabel('Category').locator('option');
    await expect(choices.filter({ hasText: 'Dining out' })).toHaveCount(1);
    await expect(choices.filter({ hasText: 'Pets' })).toHaveCount(0);

    // …but still on the expense that has it.
    await page.goto('/expenses');
    await expect(page.getByTestId('expense-row').first()).toContainText('Pets');
    await page.getByTestId('expense-row').first().getByRole('link', { name: 'Vet', exact: true }).click();
    await expect(page.getByLabel('Category').locator('option:checked')).toHaveText('Pets (archived)');
  });

  test('restores an archived category', async ({ page, context }) => {
    const pets = await createCategoryViaApi(context.request, { name: 'Pets' });
    await openCategories(page);
    await page.getByRole('button', { name: 'Archive Pets' }).click();
    await expect(page.getByRole('list', { name: 'Archived categories' })).toContainText('Pets');

    await page.getByRole('button', { name: 'Restore Pets' }).click();

    await expect(page.getByText('Pets restored')).toBeVisible();
    await expect(page.getByRole('list', { name: 'Archived categories' })).toHaveCount(0);
    await expect(page.getByRole('list', { name: 'Categories', exact: true })).toContainText(pets.name);
  });
});

test.describe('tags', () => {
  const tagRows = (page: Page) => page.getByTestId('tag-row');

  test('adds, renames and deletes a tag', async ({ page }) => {
    await openCategories(page);
    await expect(page.getByText('No tags yet.')).toBeVisible();

    await page.getByLabel('New tag').fill('trip');
    await page.getByRole('button', { name: 'Add tag' }).click();
    await expect(page.getByText('Tag added')).toBeVisible();
    await expect(tagRows(page)).toHaveCount(1);
    await expect(tagRows(page).first()).toContainText('trip');

    await page.getByRole('button', { name: 'Rename trip' }).click();
    const rename = page.getByRole('dialog', { name: 'Rename tag' });
    await rename.getByLabel('Name').fill('holiday');
    await rename.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Tag renamed')).toBeVisible();
    await expect(tagRows(page).first()).toContainText('holiday');

    await page.getByRole('button', { name: 'Delete holiday' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(page.getByText('Tag deleted')).toBeVisible();
    await expect(tagRows(page)).toHaveCount(0);
    await expect(page.getByText('No tags yet.')).toBeVisible();
  });

  test('says a tag name is taken', async ({ page, context }) => {
    await createTagViaApi(context.request, 'trip');
    await openCategories(page);

    await page.getByLabel('New tag').fill('TRIP');
    await page.getByRole('button', { name: 'Add tag' }).click();

    await expect(page.getByText('That name is already in use. Choose another.')).toBeVisible();
    await expect(tagRows(page)).toHaveCount(1);
  });

  test('puts a tag on an expense and takes it off when it is deleted', async ({ page, context }) => {
    await createTagViaApi(context.request, 'trip');
    await openCategories(page);

    await page.goto('/expenses/new');
    await page.getByLabel('Amount').fill('30');
    await page.getByLabel('Merchant').fill('Museum');
    await page.getByRole('button', { name: 'trip' }).click();
    await expect(page.getByRole('button', { name: 'trip' })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page).toHaveURL(/\/expenses$/);

    await page.getByLabel('Tag').selectOption({ label: 'trip' });
    await page.getByRole('button', { name: 'Apply filters' }).click();
    await expect(page.getByTestId('expense-row')).toHaveCount(1);

    await page.goto('/categories');
    await page.getByRole('button', { name: 'Delete trip' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(tagRows(page)).toHaveCount(0);

    await page.goto('/expenses');
    await page.getByTestId('expense-row').first().getByRole('link', { name: 'Museum', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Edit expense' })).toBeVisible();
    await expect(page.getByLabel('Amount', { exact: true })).toHaveValue('30.00');
    await expect(page.getByRole('button', { name: 'trip' })).toHaveCount(0);
  });
});
