import type { Page } from '@playwright/test';

import { type Account, expect } from './fixtures';

/**
 * Waits until React has taken over the page's form. Text typed before that is lost when it does, which makes
 * tests fail now and then. React marks the elements it has taken over with a property.
 */
export async function waitForHydration(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const form = document.querySelector('form');
    return form !== null && Object.keys(form).some((key) => key.startsWith('__reactProps'));
  });
}

/** Goes to a page with a form and waits until it can be filled in. */
export async function openForm(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await waitForHydration(page);
}

/** Creates an account through the registration page, which leaves the browser signed in. */
export async function register(page: Page, { email, password }: Account): Promise<void> {
  await openForm(page, '/register');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  // The time zone is filled in by the browser once the page has loaded.
  await expect(page.getByLabel('Time zone')).not.toHaveValue('');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

export async function signIn(
  page: Page,
  { email, password }: Account,
  { waitForDashboard = true, navigate = true } = {},
): Promise<void> {
  if (navigate) {
    await openForm(page, '/login');
  } else {
    await waitForHydration(page);
  }
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  if (waitForDashboard) {
    await expect(page).toHaveURL(/\/dashboard$/);
  }
}

export async function signOut(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Account menu' }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login$/);
}
