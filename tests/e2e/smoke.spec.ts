import { expect, test } from '@playwright/test';

test('public site, health endpoint, and fail-closed admin gate render cleanly', async ({
  page,
  request,
}) => {
  const health = await request.get('/api/health');
  expect(health.ok()).toBeTruthy();
  const payload = await health.json();
  expect(payload.status).toBe('ok');

  // Unauthenticated admin API call must fail closed (401)
  const unauthAdmin = await request.get('/api/admin/overview');
  expect(unauthAdmin.status()).toBe(401);

  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: /Shared Transportation Platform for Logistics/i }),
  ).toBeVisible();

  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: /Super Admin Access Required/i })).toBeVisible();
  await page.getByRole('button', { name: /Continue as admin1/i }).click();
  await expect(page.getByRole('heading', { name: /Operations Control Tower/i })).toBeVisible();

  await page.goto('/about');
  await expect(page.getByRole('heading', { name: /About RoutePool/i })).toBeVisible();

  await page.goto('/how-it-works');
  await expect(page.getByRole('heading', { name: /How RoutePool Works/i })).toBeVisible();
});
