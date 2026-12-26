import { test, expect } from '@playwright/test';

function uniqueEmail() {
  return `pulsewatch-e2e-${Date.now()}-${Math.random().toString(16).slice(2)}@example.test`;
}

test('anonymous visitors see the home page and can navigate to sign in', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: /Pulse\s*Watch/i })).toBeVisible();
  await page.getByRole('link', { name: 'Sign in' }).first().click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('heading', { name: 'Sign in to PulseWatch' })).toBeVisible();
});

test('register, access workspace, create a monitor and publish a status page', async ({ page }) => {
  await page.goto('/register');
  await page.getByLabel('Full name').fill('PulseWatch E2E');
  await page.getByLabel('Email address').fill(uniqueEmail());
  await page.getByLabel('Password', { exact: true }).fill('e2e-password-123');
  await page.getByLabel('Confirm password').fill('e2e-password-123');
  await page.getByRole('button', { name: 'Create account' }).click();

  await expect(page.getByRole('heading', { name: 'Monitor dashboard' })).toBeVisible();
  await page.getByRole('link', { name: /Workspace/ }).click();
  await expect(page.getByRole('heading', { name: 'Workspace settings' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Team members' })).toBeVisible();

  await page.getByRole('link', { name: /Dashboard/ }).click();
  await page.getByRole('button', { name: 'Add monitor' }).click();
  await page.getByLabel('Monitor name').fill('Public health endpoint');
  await page.getByLabel('Endpoint URL').fill('https://example.com/health');
  await page.getByRole('button', { name: 'Create monitor', exact: true }).click();
  await expect(page.getByRole('link', { name: /Public health endpoint/ })).toBeVisible();

  await page.getByRole('link', { name: /Status pages/ }).click();
  await page.getByLabel('Page title').fill('PulseWatch E2E public status');
  await page.getByLabel('Public health endpoint').check();
  await page.getByRole('button', { name: 'Create status page' }).click();
  const publicLink = page.locator('a[href*="/status/"]').last();
  await expect(publicLink).toBeVisible();
  const publicUrl = await publicLink.getAttribute('href');
  expect(publicUrl).toBeTruthy();
  if (!publicUrl) throw new Error('Missing public status URL');
  await page.goto(publicUrl);
  await expect(page.getByRole('heading', { name: 'PulseWatch E2E public status' })).toBeVisible();
  await expect(page.getByText('Public health endpoint', { exact: true })).toBeVisible();
});
