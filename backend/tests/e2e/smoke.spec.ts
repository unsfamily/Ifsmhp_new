import { expect, test } from '@playwright/test';

test('public home page renders', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle(/IFSMHP/);
  const enter = page.getByRole('button', { name: 'Enter the site' });
  if (await enter.isVisible().catch(() => false)) {
    await enter.click();
  }
  await expect(
    page.getByRole('heading', {
      name: /International Forum of Scientists and Mental Health Professionals/,
    }),
  ).toBeVisible();
  await expect(page.getByRole('heading', { name: /Advancing Global Research/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /View Published Research Papers/ })).toHaveCount(0);
});

test('events page past archive follows the public past-events total', async ({ page, request }) => {
  const apiBase = process.env.VITE_API_BASE_URL ?? 'http://localhost:5001/api/v1';
  const pastResponse = await request.get(`${apiBase}/public/events`, {
    params: { tab: 'past', page: 1, limit: 2 },
  });
  expect(pastResponse.ok()).toBeTruthy();
  const pastBody = await pastResponse.json();
  const pastTotal = pastBody?.data?.pagination?.total ?? 0;

  await page.goto('/events');
  await expect(page).toHaveTitle(/IFSMHP/);
  const enter = page.getByRole('button', { name: 'Enter the site' });
  if (await enter.isVisible().catch(() => false)) {
    await enter.click();
  }
  await expect(page.getByRole('heading', { name: /Events/i }).first()).toBeVisible();
  const archive = page.getByRole('heading', { name: 'Past Symposia & Events' });
  if (pastTotal > 0) {
    await expect(archive).toBeVisible();
  } else {
    await expect(archive).toHaveCount(0);
  }
});

test('an unknown email is not given a sign-in code', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email Address').fill('nobody-playwright@example.test');
  await page.getByRole('button', { name: 'Email me a sign-in code' }).click();
  await expect(page.getByText('No account found with this email.')).toBeVisible();
});

test('an administrator can sign in with a password', async ({ page }) => {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Use password sign-in' }).click();
  await page.getByLabel('Email Address').fill('admin@ifsmhp.local');
  await page.getByRole('textbox', { name: 'Password' }).fill('ChangeMeNow!2026');
  await page.getByRole('button', { name: 'Sign In' }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByText('Administrator', { exact: true })).toBeVisible();
});
