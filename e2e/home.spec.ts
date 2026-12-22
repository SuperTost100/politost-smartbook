import { test, expect } from '@playwright/test';

test.describe('Home', () => {
  test('shows catalog with builtin smartbooks', async ({ page }) => {
    const platformRequests: string[] = [];
    page.on('request', (request) => {
      if (/\/(api|auth|users)\//.test(new URL(request.url()).pathname)) platformRequests.push(request.url());
    });
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'I tuoi libri', exact: true })).toBeVisible();

    await expect(page.getByRole('link', { name: /Guida di esempio/ })).toBeVisible();
    await expect(page.locator('.sb-book')).toHaveCount(1);
    if (process.env.VITE_PLATFORM_ENABLED !== 'true') {
      await expect(page.getByRole('link', { name: 'Accedi' })).toHaveCount(0);
      expect(platformRequests).toEqual([]);
    }
  });

  test('the loading page is dark from its first frame in dark mode', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    // The colours of every frame with a loading text: text for one theme on the other's background cannot be read.
    await page.addInitScript(() => {
      const seen = new Set<string>();
      Object.assign(window, { loadingColours: seen });
      const frame = () => {
        const text = document.querySelector('.app-loading p, .section-loading p');
        if (text) seen.add(`${getComputedStyle(text).color} on ${getComputedStyle(document.body).backgroundColor}`);
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    });
    await page.goto('/libro/esempio/esercizi');
    await expect(page.locator('.sb-ex').first()).toBeVisible();
    const seen = await page.evaluate(() => [...(window as unknown as { loadingColours: Set<string> }).loadingColours]);
    expect(seen).toEqual(['rgb(200, 185, 167) on rgb(38, 33, 29)']);
  });

  test('opens a book where the browser blocks site data', async ({ page }) => {
    // What "block site data" does in Chrome and Firefox: touching the storage objects throws.
    await page.addInitScript(() => {
      const blocked = () => { throw new DOMException('The operation is insecure.', 'SecurityError'); };
      for (const name of ['localStorage', 'sessionStorage', 'indexedDB']) {
        Object.defineProperty(window, name, { get: blocked, configurable: true });
      }
    });
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'I tuoi libri', exact: true })).toBeVisible();
    await page.getByRole('link', { name: /Guida di esempio/ }).first().click();
    await expect(page.getByRole('heading', { level: 1, name: 'Benvenuto' })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('shows ptsb upload area', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText('Hai un libro digitale?')).toBeVisible();
    await expect(page.getByRole('button', { name: /file \.ptsb/ })).toBeVisible();
  });
});
