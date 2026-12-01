import { expect, test } from '@playwright/test';

/**
 * Local dev mode: demo login, simulated warning through the in-process worker, and the outbox.
 * The e2e servers always run in dev mode (APP_ENV=development, no Supabase). If the login page
 * shows no dev section anyway, the build had real Supabase values, and this spec skips itself.
 */
test('dev mode: demo login, simulated wind warning turns the light yellow, outbox shows the push', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/nb/login');
  const owner = page.getByRole('button', { name: 'Logg inn som eier' });
  const hasDev = await owner.waitFor({ timeout: 10_000 }).then(() => true, () => false);
  test.skip(!hasDev, 'Dev mode is not active (a Supabase URL is configured), so there is no demo login to test.');

  await expect(page.getByRole('heading', { name: 'Utviklingsmodus' })).toBeVisible();
  await owner.click();
  await expect(page).toHaveURL(/\/nb\/dashboard$/, { timeout: 60_000 });

  await expect(page.getByTestId('object-card')).toHaveCount(4, { timeout: 30_000 });
  await expect(page.getByTestId('object-card').filter({ hasText: 'Uten plassering' })).toContainText('Varsling er ikke mulig');

  await page.getByTestId('object-card').filter({ hasText: 'Bjørnvika' }).click();
  await expect(page.getByRole('heading', { name: 'Bjørnvika' })).toBeVisible();
  await page.getByRole('button', { name: 'Simuler gult vindvarsel' }).click();

  // The worker runs in the API process; poll until the pipeline has processed the alert.
  await expect(async () => {
    await page.reload();
    await expect(page.getByRole('img', { name: /^Gult lys/ }).first()).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 25_000, intervals: [1_000, 2_000] });

  await page.getByRole('link', { name: 'Dev' }).click();
  await expect(page.getByRole('heading', { name: 'Utviklerverktøy' })).toBeVisible();
  await expect(page.getByTestId('outbox-row').filter({ hasText: 'Bjørnvika' }).first()).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('outbox-row').filter({ hasText: /push|sms/ }).first()).toBeVisible();

  await page.getByRole('button', { name: 'Logg ut' }).click();
  await expect(page).toHaveURL(/\/nb\/login$/);
});
