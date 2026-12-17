import { test, expect } from '@playwright/test';

// The service worker runs in production builds, which is what the e2e server serves.
test('after one visit the reader opens offline, with the files of this build', async ({ context, page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'I tuoi libri', exact: true })).toBeVisible();
  // Installed, activated and holding index.html with the entry script it names.
  const entry = await page.locator('script[type=module][src*="/assets/"]').getAttribute('src');
  await expect.poll(() => page.evaluate(async (src) => {
    const keys = await caches.keys();
    const cache = keys.find((k) => k.startsWith('smartbook-'));
    return keys.length === 1 && !!cache && !!(await (await caches.open(cache)).match(src!, { ignoreVary: true }));
  }, entry), { timeout: 15_000 }).toBe(true);

  await context.setOffline(true);
  await page.goto('/libro/esempio/capitolo/benvenuto');
  await expect(page.getByRole('heading', { level: 1, name: 'Benvenuto' })).toBeVisible();
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'I tuoi libri', exact: true })).toBeVisible();
});
