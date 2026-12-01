import type { Page } from '@playwright/test';

import { mailTextsTo, resetLinkSentTo } from './support/mail';
import { registerViaApi } from './support/api';
import { expect, newAccount, test } from './support/fixtures';
import { openForm, signIn } from './support/session';

const NEW_PASSWORD = 'staple battery horse 42';

test.beforeEach(async ({ context }) => {
  // Not signed in afterwards: this is for someone who has forgotten the password.
  await context.clearCookies();
});

async function askForLink(page: Page, email: string) {
  await openForm(page, '/forgot-password');
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Send the link' }).click();
  await expect(page.getByRole('status')).toContainText(`If there is an account for ${email}`);
}

test('sends a link by email, and a new password lets the user in', async ({ page, context }) => {
  const account = newAccount();
  await registerViaApi(context.request, account);
  await context.clearCookies();

  await askForLink(page, account.email);
  const link = await resetLinkSentTo(account.email);

  await page.goto(link);
  await expect(page.getByRole('heading', { level: 1, name: 'Choose a new password' })).toBeAttached();
  await page.getByLabel('New password', { exact: true }).fill(NEW_PASSWORD);
  await page.getByLabel('Repeat the new password').fill(NEW_PASSWORD);
  await page.getByRole('button', { name: 'Change password' }).click();

  await expect(page.getByRole('status')).toContainText('Your password has been changed');
  // Used up, so it is not left in the address bar.
  await expect(page).toHaveURL(/\/reset-password$/);
  await page.getByRole('link', { name: 'Sign in' }).click();
  await signIn(page, { email: account.email, password: NEW_PASSWORD }, { navigate: false });
  await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible();
});

test('does not accept the old password afterwards', async ({ page, context }) => {
  const account = newAccount();
  await registerViaApi(context.request, account);
  await context.clearCookies();
  await askForLink(page, account.email);
  await page.goto(await resetLinkSentTo(account.email));
  await page.getByLabel('New password', { exact: true }).fill(NEW_PASSWORD);
  await page.getByLabel('Repeat the new password').fill(NEW_PASSWORD);
  await page.getByRole('button', { name: 'Change password' }).click();
  await expect(page.getByRole('status')).toContainText('Your password has been changed');

  await openForm(page, '/login');
  await page.getByLabel('Email').fill(account.email);
  await page.getByLabel('Password').fill(account.password);
  await page.getByRole('button', { name: 'Sign in' }).click();

  await expect(page.getByRole('main').getByRole('alert')).toHaveText('The email or password is not correct.');
});

test('says the same thing for an address that has no account, and sends nothing', async ({ page }) => {
  const email = newAccount().email;

  await askForLink(page, email);

  await page.waitForTimeout(1000);
  expect(await mailTextsTo(email)).toEqual([]);
});

test('refuses a link that has been used, and offers to send another', async ({ page, context }) => {
  const account = newAccount();
  await registerViaApi(context.request, account);
  await context.clearCookies();
  await askForLink(page, account.email);
  const link = await resetLinkSentTo(account.email);
  await page.goto(link);
  await page.getByLabel('New password', { exact: true }).fill(NEW_PASSWORD);
  await page.getByLabel('Repeat the new password').fill(NEW_PASSWORD);
  await page.getByRole('button', { name: 'Change password' }).click();
  await expect(page.getByRole('status')).toContainText('Your password has been changed');

  // Away first: a link that differs only after the # would not load the page again.
  await page.goto('/');
  await page.goto(link);
  await page.getByLabel('New password', { exact: true }).fill('another password 99');
  await page.getByLabel('Repeat the new password').fill('another password 99');
  await page.getByRole('button', { name: 'Change password' }).click();

  await expect(page.getByRole('main').getByRole('alert')).toContainText(
    'This link is not valid, or has expired or been used.',
  );
  await expect(page.getByRole('link', { name: 'Send me a new link' })).toBeVisible();
});

test('says a page without a link is not a link', async ({ page }) => {
  await page.goto('/reset-password');

  await expect(page.getByRole('main').getByRole('alert')).toContainText('This link is not valid');
});

test('checks the new password before sending it', async ({ page, context }) => {
  const account = newAccount();
  await registerViaApi(context.request, account);
  await context.clearCookies();
  await askForLink(page, account.email);
  await page.goto(await resetLinkSentTo(account.email));

  await page.getByLabel('New password', { exact: true }).fill('short');
  await page.getByLabel('Repeat the new password').fill('short');
  await page.getByRole('button', { name: 'Change password' }).click();
  await expect(page.getByText('Use at least 12 characters.')).toBeVisible();

  await page.getByLabel('New password', { exact: true }).fill(NEW_PASSWORD);
  await page.getByLabel('Repeat the new password').fill(`${NEW_PASSWORD}!`);
  await page.getByRole('button', { name: 'Change password' }).click();
  await expect(page.getByText('The passwords do not match.')).toBeVisible();

  // Nothing was used up by the attempts.
  await page.getByLabel('Repeat the new password').fill(NEW_PASSWORD);
  await page.getByRole('button', { name: 'Change password' }).click();
  await expect(page.getByRole('status')).toContainText('Your password has been changed');
});

test('can be reached from the sign-in page', async ({ page }) => {
  await openForm(page, '/login');

  await page.getByRole('link', { name: 'Forgot your password?' }).click();

  await expect(page).toHaveURL(/\/forgot-password$/);
});
