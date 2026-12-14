import { expect, test, type Page } from '@playwright/test';
import { installE2eRoutes } from './support/e2eRoutes';

const username = 'NewTrainer';
const email = 'trainer@example.invalid';
const password = 'Trainer123!';
const profilePath = '**/users/update-user/new-trainer';
const success = /Successfully registered and logged in/i;

async function submitRegistration(page: Page) {
  await page.goto('/register');
  await page.getByRole('button', { name: 'Continue with email' }).click();
  await page.getByLabel('Username').fill(username);
  await page.locator('#register-email').fill(email);
  const next = page.getByTestId('register-button');
  await next.click();
  await page.locator('#register-password').fill(password);
  await page.locator('#register-confirm-password').fill(password);
  await next.click();
  await page.locator('#register-pokemon-go-name').fill('TrainerGO');
  await next.click();
  await next.click();
  await next.click();
}

async function installRegistration(page: Page) {
  await installE2eRoutes(page);
  const session = {
    user_id: 'new-trainer', username, email, pokemonGoName: 'TrainerGO', trainerCode: null,
    allowLocation: false, location: null, coordinates: null,
    accessTokenExpiry: new Date(Date.now() + 900_000).toISOString(),
    refreshTokenExpiry: new Date(Date.now() + 86_400_000).toISOString(),
  };
  const calls: string[] = [];
  await page.route('**/auth/register', async (route) => {
    calls.push('register');
    expect(route.request().postDataJSON()).toMatchObject({
      username, email, password, device_id: expect.any(String),
    });
    await route.fulfill({ status: 201, json: { ...session, user: { username, email, location: null } } });
  });
  await page.route('**/auth/login', async (route) => {
    calls.push('login');
    await route.fulfill({ json: session });
  });
  return calls;
}

test('registration waits for the profile before the first authenticated app load', async ({ page }) => {
  await page.clock.install();
  const calls = await installRegistration(page);
  const profile = Promise.withResolvers<void>();
  await page.route(profilePath, async (route) => {
    calls.push('profile');
    expect(route.request().method()).toBe('PUT');
    expect(route.request().postDataJSON()).toEqual({ username, pokemonGoName: 'TrainerGO' });
    await profile.promise;
    await route.fulfill({ json: { success: true } });
  });
  page.on('request', (request) => {
    if (request.url().endsWith('/users/trades')) calls.push('trades');
  });

  await submitRegistration(page);
  await expect.poll(() => calls).toEqual(['register', 'profile']);
  // Outlast both the old login delay and the success screen's redirect.
  await page.clock.fastForward(6_000);
  await expect(page).toHaveURL(/\/register$/);
  await expect(page.getByRole('heading', { name: success })).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('user'))).toBeNull();
  expect(calls).toEqual(['register', 'profile']);
  profile.resolve();
  await expect(page.getByRole('heading', { name: success })).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
  await expect.poll(() => calls).toContain('trades');
  expect(calls.slice(0, 3)).toEqual(['register', 'profile', 'trades']);
  const firstLoadCount = calls.length;
  await page.reload();
  await expect.poll(() => calls.slice(firstLoadCount)).toContain('trades');
  expect(calls.filter((call) => call !== 'trades')).toEqual(['register', 'profile']);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('user')!))).toMatchObject({
    user_id: 'new-trainer', username, email, pokemonGoName: 'TrainerGO',
  });
});

test('an incomplete signup response never starts a session or writes a profile without an ID', async ({ page }) => {
  const calls = await installRegistration(page);
  await page.route('**/auth/register', (route) =>
    route.fulfill({ status: 201, json: { user: { username, email } } }));
  await page.route('**/users/update-user/**', (route) => {
    calls.push('profile');
    return route.fulfill({ json: { success: false } });
  });
  await submitRegistration(page);
  await expect(page.getByRole('heading', { name: 'Account created' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Sign in', exact: true })).toBeVisible();
  expect(calls).toEqual([]);
  expect(await page.evaluate(() => localStorage.getItem('user'))).toBeNull();
});

for (const recovery of ['retry', 'later sign-in']) {
  test('profile failure recovers through ' + recovery + ' without registering twice', async ({ page }) => {
    const calls = await installRegistration(page);
    await page.route(profilePath, async (route) => {
      calls.push('profile');
      await route.fulfill({ json: { success: true } });
    });
    await page.route(profilePath, async (route) => {
      calls.push('failed profile');
      await route.fulfill({ status: 503, json: { message: 'Temporarily unavailable' } });
    }, { times: 1 });

    await submitRegistration(page);
    const retry = page.getByRole('button', { name: 'Retry profile setup' });
    await expect(retry).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('user'))).toBeNull();
    expect(calls).toEqual(['register', 'failed profile']);
    if (recovery === 'retry') {
      await retry.click();
      await expect(page.getByRole('heading', { name: success })).toBeVisible();
      expect(calls).toEqual(['register', 'failed profile', 'profile']);
    } else {
      await page.goto('/login');
      await page.getByPlaceholder('Username or Email').fill(username);
      await page.getByPlaceholder('Password', { exact: true }).fill(password);
      await page.getByRole('button', { name: 'Login', exact: true }).click();
      await expect(page.getByRole('heading', { name: /Successfully logged in/i })).toBeVisible();
      expect(calls).toEqual(['register', 'failed profile', 'login', 'profile']);
    }
    expect(await page.evaluate(() => localStorage.getItem('pendingProfileUserId'))).toBeNull();
  });
}
