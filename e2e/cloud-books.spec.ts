import { test, expect } from '@playwright/test';
import { preparePlatformShell } from './helpers/platform';

// Runs in CI's second pass, which builds with the platform on (.github/workflows/ci.yml).
test.describe('Cloud book', () => {
  test.skip(process.env.VITE_PLATFORM_ENABLED !== 'true', 'Cloud books need the platform build.');

  test('a chapter address the book does not have says so instead of loading forever', async ({ page }) => {
    await preparePlatformShell(page);
    await page.route('**/api/catalog', (route) => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ books: [{
        id: 'nuvola', title: 'Libro in cloud', subject: 'Prova', access: 'public', delivery: 'cloud',
        chapters: [{ id: 'primo', number: 1, title: 'Primo', file: '01-primo.md' }],
      }] }),
    }));
    await page.goto('/libro/nuvola/capitolo/nessuno');
    await expect(page.getByRole('heading', { name: 'Capitolo non trovato' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Vai al primo capitolo' })).toHaveAttribute('href', '/libro/nuvola/capitolo/primo');
  });
});
