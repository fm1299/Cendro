import { expect, newAccount, test } from './support/fixtures';
import { openForm, register, signIn, signOut } from './support/session';

test.describe('authentication', () => {
  test('registers, lands on the dashboard, signs out and signs in again', async ({ page }) => {
    const account = newAccount();

    await register(page, account);
    await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible();

    await signOut(page);
    await expect(page).toHaveURL(/\/login$/);

    await signIn(page, account);
    await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible();
  });

  test('keeps the tokens in cookies that scripts cannot read', async ({ page, context }) => {
    await register(page, newAccount());

    const cookies = await context.cookies();
    const session = cookies.filter((cookie) => cookie.name.startsWith('__Host-'));
    expect(session.map((cookie) => cookie.name).sort()).toEqual(['__Host-at', '__Host-rt']);
    for (const cookie of session) {
      expect(cookie).toMatchObject({ httpOnly: true, secure: true, sameSite: 'Lax', path: '/' });
    }

    const visibleToScripts = await page.evaluate(() => document.cookie);
    expect(visibleToScripts).not.toContain('__Host-');
    const stored = await page.evaluate(() =>
      JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage)]),
    );
    for (const { value } of session) {
      expect(stored).not.toContain(value);
    }
  });

  test('never puts a token in a response body', async ({ page }) => {
    const account = newAccount();
    const bodies: string[] = [];
    page.on('response', (response) => {
      if (response.url().includes('/api/')) {
        void response.text().then(
          (text) => bodies.push(text),
          () => undefined,
        );
      }
    });

    await register(page, account);
    await signOut(page);
    await signIn(page, account);
    await expect(page).toHaveURL(/\/dashboard$/);

    expect(bodies.length).toBeGreaterThan(0);
    for (const body of bodies) {
      expect(body).not.toMatch(/accessToken|refreshToken/);
    }
  });

  test('sends a visitor away from a page that needs an account, and back after signing in', async ({
    page,
  }) => {
    const account = newAccount();
    await register(page, account);
    await signOut(page);

    await page.goto('/settings');
    await expect(page).toHaveURL(/\/login\?next=%2Fsettings$/);
    await signIn(page, account, { waitForDashboard: false, navigate: false });

    await expect(page).toHaveURL(/\/settings$/);
  });

  test('keeps a signed-in user away from the sign-in pages', async ({ page }) => {
    await register(page, newAccount());

    await page.goto('/login');

    await expect(page).toHaveURL(/\/dashboard$/);
  });

  test('says a wrong password is wrong, in words rather than a code', async ({ page }) => {
    const account = newAccount();
    await register(page, account);
    await signOut(page);

    await openForm(page, '/login');
    await page.getByLabel('Email').fill(account.email);
    await page.getByLabel('Password').fill('not the password!');
    await page.getByRole('button', { name: 'Sign in' }).click();

    await expect(page.getByRole('main').getByRole('alert')).toHaveText(
      'The email or password is not correct.',
    );
    await expect(page).toHaveURL(/\/login$/);
  });

  test('points at the fields that are not valid before asking the server', async ({ page }) => {
    await openForm(page, '/register');

    await page.getByLabel('Email').fill('not an email');
    await page.getByLabel('Password', { exact: true }).fill('short');
    await page.getByRole('button', { name: 'Create account' }).click();

    await expect(page.getByText('Enter a valid email address.')).toBeVisible();
    await expect(page.getByText('Use at least 12 characters.')).toBeVisible();
    await expect(page).toHaveURL(/\/register$/);
  });

  test('ignores a destination that is not a page of the app', async ({ page }) => {
    const account = newAccount();
    await register(page, account);
    await signOut(page);

    await page.goto('/login?next=https%3A%2F%2Fevil.example.com');
    await signIn(page, account, { waitForDashboard: false, navigate: false });

    await expect(page).toHaveURL(/localhost:3000\/dashboard$/);
  });

  test('refuses a change that does not come from the app’s own pages', async ({ request }) => {
    const response = await request.post('/api/auth/login', {
      data: { email: 'someone@example.com', password: 'whatever it is' },
    });

    expect(response.status()).toBe(403);
    expect(await response.json()).toMatchObject({ code: 'FORBIDDEN' });
  });
});
