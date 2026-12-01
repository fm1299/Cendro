import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';

import { createCategoryViaApi, createExpenseViaApi, createTagViaApi, registerViaApi } from './support/api';
import { expect, newAccount, test } from './support/fixtures';
import { openForm, signIn } from './support/session';

/** WCAG 2.2 level AA, which is what NFR-USA-2 asks for. */
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const THEMES = ['light', 'dark'] as const;

async function scan(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  // Described in full, so that a failure says which element and what to do.
  return violations.map(({ id, impact, help, nodes }) => ({
    id,
    impact,
    help,
    targets: nodes.map(({ target }) => target.join(' ')),
  }));
}

/** Waits until the page has drawn what it came to show. */
async function settled(page: Page) {
  await expect(page.locator('main').first()).toBeVisible();
  await expect(page.getByRole('status')).toHaveCount(0);
}

test.describe('accessibility of signed-out pages', () => {
  for (const theme of THEMES) {
    for (const [name, path] of [
      ['sign in', '/login'],
      ['register', '/register'],
      ['forgot password', '/forgot-password'],
      ['reset password', '/reset-password'],
      ['home', '/'],
    ] as const) {
      test(`${name} has no violations in the ${theme} theme`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: theme });
        await page.goto(path);
        await settled(page);
        await expect(page.locator('html')).toHaveClass(theme === 'dark' ? /dark/ : /^(?!.*dark)/);

        expect(await scan(page)).toEqual([]);
      });
    }
  }
});

test.describe('accessibility of signed-in pages', () => {
  test.beforeEach(async ({ context }) => {
    await registerViaApi(context.request, newAccount());
    await createCategoryViaApi(context.request, { name: 'Pets' });
    await createTagViaApi(context.request, 'trip');
    for (const [index, merchant] of ['Cafe', 'Market', 'Bus'].entries()) {
      await createExpenseViaApi(context.request, {
        merchant,
        amountMinor: 1000 * (index + 1),
        occurredOn: `2026-06-0${index + 1}`,
        note: index === 0 ? 'Breakfast' : null,
      });
    }
  });

  for (const theme of THEMES) {
    test.describe(`in the ${theme} theme`, () => {
      test.beforeEach(async ({ page }) => {
        await page.emulateMedia({ colorScheme: theme });
      });

      for (const [name, path, ready] of [
        ['dashboard', '/dashboard?month=2026-06', (page: Page) => page.getByTestId('breakdown-row').first()],
        ['expense list', '/expenses', (page: Page) => page.getByTestId('expense-row').first()],
        ['new expense', '/expenses/new', (page: Page) => page.getByLabel('Amount')],
        ['categories and tags', '/categories', (page: Page) => page.getByTestId('tag-row').first()],
        ['settings', '/settings', (page: Page) => page.getByLabel('Budget alerts (% of the budget)')],
      ] as const) {
        test(`${name} has no violations`, async ({ page }) => {
          await page.goto(path);
          await expect(ready(page)).toBeVisible();
          await settled(page);

          expect(await scan(page)).toEqual([]);
        });
      }

      test('the expense form has no violations with errors showing', async ({ page }) => {
        await page.goto('/expenses/new');
        await page.getByRole('button', { name: 'Save' }).click();
        await expect(page.getByText('This field is required.')).toBeVisible();

        expect(await scan(page)).toEqual([]);
      });

      test('the edit form has no violations', async ({ page }) => {
        await page.goto('/expenses');
        await page.getByTestId('expense-row').first().getByRole('link', { name: 'Bus', exact: true }).click();
        await expect(page.getByLabel('Amount', { exact: true })).toHaveValue('30.00');

        expect(await scan(page)).toEqual([]);
      });

      test('an open dialog has no violations', async ({ page }) => {
        await page.goto('/expenses');
        await page.getByRole('button', { name: 'Delete Cafe' }).click();
        await expect(page.getByRole('dialog')).toBeVisible();

        expect(await scan(page)).toEqual([]);
      });

      test('an open menu has no violations', async ({ page }) => {
        await page.goto('/expenses/new');
        await expect(page.getByLabel('Amount')).toBeVisible();

        await page.getByRole('button', { name: 'Account menu' }).click();
        await expect(page.getByRole('menu')).toBeVisible();
        expect(await scan(page)).toEqual([]);
      });
    });
  }
});

/** Presses Tab until the element has the focus, which is how someone without a mouse gets to it. */
async function tabTo(page: Page, target: Locator, limit = 60) {
  for (let presses = 0; presses < limit; presses += 1) {
    if (await target.evaluate((element) => element === document.activeElement)) {
      return;
    }
    await page.keyboard.press('Tab');
  }
  throw new Error(`Tab did not reach ${String(target)} in ${limit} presses`);
}

test.describe('with the keyboard alone', () => {
  test('registers, adds an expense, finds it, edits it and deletes it', async ({ page }) => {
    const account = newAccount();

    // Register.
    await openForm(page, '/register');
    await tabTo(page, page.getByLabel('Email'));
    await page.keyboard.type(account.email);
    await page.keyboard.press('Tab');
    await page.keyboard.type(account.password);
    await expect(page.getByLabel('Time zone', { exact: true })).not.toHaveValue('');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/dashboard$/);

    // Reach the new expense page through the skip link, the navigation and the page's own link.
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
    await tabTo(page, page.getByRole('link', { name: 'New expense' }));
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/expenses\/new$/);

    // Fill the form: the amount, then the merchant, then the category from the list.
    await tabTo(page, page.getByLabel('Amount'));
    await page.keyboard.type('12.5');
    await tabTo(page, page.getByLabel('Merchant'));
    await page.keyboard.type('Corner Cafe');
    const category = page.getByLabel('Category');
    await tabTo(page, category);
    await page.keyboard.press('ArrowDown');
    await expect(category.locator('option:checked')).not.toHaveText('Uncategorized');
    await tabTo(page, page.getByRole('button', { name: 'Save' }));
    await page.keyboard.press('Enter');

    // It is in the list.
    await expect(page).toHaveURL(/\/expenses$/);
    const row = page.getByTestId('expense-row').first();
    await expect(row).toContainText('Corner Cafe');
    await expect(row).toContainText('12.50');

    // Edit it.
    await tabTo(page, row.getByRole('link', { name: 'Corner Cafe', exact: true }));
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 1, name: 'Edit expense' })).toBeVisible();
    await tabTo(page, page.getByLabel('Amount', { exact: true }));
    await page.keyboard.press('Control+a');
    await page.keyboard.type('20');
    await tabTo(page, page.getByRole('button', { name: 'Save' }));
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/expenses$/);
    await expect(page.getByTestId('expense-row').first()).toContainText('20.00');

    // Delete it, and back out of the question once first.
    const remove = page.getByRole('button', { name: 'Delete Corner Cafe' });
    await tabTo(page, remove);
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
    // The focus goes back to what opened the dialog.
    await expect(remove).toBeFocused();
    await page.keyboard.press('Enter');
    await tabTo(page, page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }));
    await page.keyboard.press('Enter');
    await expect(page.getByText('No expenses yet.')).toBeVisible();
  });

  test('signs in and out, and changes the theme', async ({ page, context }) => {
    const account = newAccount();
    await registerViaApi(context.request, account);
    await context.clearCookies();
    await openForm(page, '/login');

    await tabTo(page, page.getByLabel('Email'));
    await page.keyboard.type(account.email);
    await page.keyboard.press('Tab');
    await page.keyboard.type(account.password);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/dashboard$/);

    await tabTo(page, page.getByRole('button', { name: 'Change theme' }));
    await page.keyboard.press('Enter');
    await expect(page.getByRole('menu')).toBeVisible();
    // Typing the first letters of a choice goes to it.
    await page.keyboard.type('Dark');
    await page.keyboard.press('Enter');
    await expect(page.locator('html')).toHaveClass(/dark/);

    await tabTo(page, page.getByRole('button', { name: 'Account menu' }));
    await page.keyboard.press('Enter');
    await expect(page.getByRole('menu')).toBeVisible();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/login$/);
  });

  test('shows where the focus is', async ({ page, context }) => {
    await registerViaApi(context.request, newAccount());
    await page.goto('/expenses/new');
    await expect(page.getByLabel('Amount')).toBeVisible();

    await tabTo(page, page.getByLabel('Merchant'));

    const outline = await page.getByLabel('Merchant').evaluate((element) => {
      const style = getComputedStyle(element);
      return { shadow: style.boxShadow, outline: style.outlineStyle };
    });
    // The ring around a focused field is a box shadow, which must not be empty.
    expect(outline.shadow !== 'none' || outline.outline !== 'none').toBe(true);
  });

  test('reaches every page through the navigation', async ({ page, context }) => {
    await registerViaApi(context.request, newAccount());
    await page.goto('/dashboard');

    for (const [name, url] of [
      ['Expenses', /\/expenses$/],
      ['Categories', /\/categories$/],
      ['Settings', /\/settings$/],
      ['Dashboard', /\/dashboard$/],
    ] as const) {
      await tabTo(page, page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name }));
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(url);
    }
  });
});

test('signing in is possible with only the keyboard after a failed attempt', async ({ page, context }) => {
  const account = newAccount();
  await registerViaApi(context.request, account);
  await context.clearCookies();

  await openForm(page, '/login');
  await page.getByLabel('Email').fill(account.email);
  await page.getByLabel('Password').fill('wrong password here');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main').getByRole('alert')).toBeVisible();

  await signIn(page, account, { navigate: false });
  await expect(page).toHaveURL(/\/dashboard$/);
});
