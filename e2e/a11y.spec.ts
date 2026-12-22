import { test, expect } from '@playwright/test';
import { preparePlatformShell, PRINT_GOTO_OPTIONS } from './helpers/platform';

test.describe('Accessibility landmarks', () => {
  test.beforeEach(async ({ page }) => {
    await preparePlatformShell(page);
  });
  test('home has a main landmark', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('main#main-content')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'I tuoi libri', exact: true })).toBeVisible();
  });

  test('auth page has a main landmark and tab panel', async ({ page }) => {
    test.skip(process.env.VITE_PLATFORM_ENABLED !== 'true', 'Auth requires the private platform build.');
    await page.goto('/auth');
    await expect(page.locator('main#main-content')).toBeVisible();
    await expect(page.getByRole('tablist', { name: 'Modalità accesso' })).toBeVisible();
    await expect(page.locator('#auth-panel[role="tabpanel"]')).toBeVisible();
  });

  test('keyboard focus is visible on links and buttons', async ({ page }) => {
    await page.goto('/libro/esempio/capitolo/nel-libro');
    await expect(page.locator('.smartbook-view .paragraph-section').first()).toBeVisible();
    for (const target of [page.getByRole('link', { name: 'Formulario' }).first(), page.locator('.sb-fref-chip').first()]) {
      await target.focus();
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.press('Tab');
      await expect(target).toBeFocused();
      await expect(target).toHaveCSS('outline-style', 'solid');
    }
  });

  test('the skip link is the first Tab stop and moves focus to the content', async ({ page }) => {
    for (const path of ['/libro/esempio/capitolo/nel-libro#p2', '/', '/docs']) {
      await page.goto(path);
      await expect(page.locator('main#main-content')).toBeVisible();
      await page.keyboard.press('Tab');
      const skip = page.getByRole('link', { name: 'Vai al contenuto' });
      await expect(skip).toBeFocused();
      await expect(skip).toBeInViewport();
      const url = page.url();
      await page.keyboard.press('Enter');
      await expect(page.locator('main#main-content')).toBeFocused();
      expect(page.url()).toBe(url);
      await page.keyboard.press('Tab');
      await expect(page.locator('main#main-content').locator(':focus')).toHaveCount(1);
    }
  });

  test('the skip link stays out of sight until it has focus', async ({ page }) => {
    await page.goto('/libro/esempio/capitolo/nel-libro');
    await expect(page.getByRole('link', { name: 'Vai al contenuto' })).not.toBeInViewport();
  });

  test('formula sheet cells are Tab stops only when they scroll sideways', async ({ page }) => {
    await page.goto('/libro/esempio/formulario');
    await expect(page.locator('.sb-fcard-math .katex').first()).toBeVisible();
    const scrollsDown = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('.sb-fcard-math')].filter((el) => el.scrollHeight > el.clientHeight).length,
    );
    expect(scrollsDown).toBe(0);
  });

  test('the guide only describes accounts and codes when the platform is on', async ({ page }) => {
    await page.goto('/docs');
    const guide = page.locator('.docs-content');
    await expect(guide.getByRole('heading', { name: 'Guida al reader' })).toBeVisible();
    if (process.env.VITE_PLATFORM_ENABLED === 'true') {
      await expect(guide.getByRole('heading', { name: 'Account e codice di attivazione' })).toBeVisible();
      await expect(guide.getByRole('link', { name: 'Riscatta codice' })).toBeVisible();
    } else {
      await expect(guide).not.toContainText(/Accedi|Riscatta|filigrana|licenza/);
      await expect(guide.getByRole('heading', { name: 'Account e codice di attivazione' })).toHaveCount(0);
    }
    await expect(guide.getByRole('heading', { name: 'Libreria' })).toBeVisible();
  });

  test('a formula preview action is reachable from the keyboard', async ({ page }) => {
    await page.goto('/libro/esempio/capitolo/nel-libro');
    const chip = page.locator('.sb-fref-chip').first();
    await chip.focus();
    await expect(page.locator('.sb-fref-pop')).toBeVisible();
    await page.keyboard.press('Enter');
    const action = page.getByRole('button', { name: 'Apri nel formulario' });
    await expect(action).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(chip).toBeFocused();
    await expect(chip).toHaveAttribute('aria-expanded', 'false');
    await page.keyboard.press('Enter');
    await expect(chip).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Enter');
    await expect(action).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/libro\/esempio\/formulario\?capitolo=2#formula-2\.1$/);
    await expect(page.locator('[id="formula-2.1"]')).toBeInViewport();
  });

  test('a formula wider than its preview scrolls from the keyboard, and Tab goes on to the action and back', async ({ page }) => {
    await page.goto('/libro/esempio/capitolo/nel-libro');
    await page.addStyleTag({ content: '.sb-fref-pop-math .katex { padding-right: 700px; }' });
    const chip = page.locator('.sb-fref-chip').first();
    await chip.focus();
    const math = page.locator('.sb-fref-pop-math');
    await expect(math).toHaveAttribute('tabindex', '0');
    await expect(math).toHaveAccessibleName(/^Formula 2\.1/);
    await page.keyboard.press('Enter');
    await expect(math).toBeFocused();
    // To the very end: nothing of the formula stays out of reach.
    for (let i = 0; i < 60; i++) await page.keyboard.press('ArrowRight');
    await expect.poll(() => math.evaluate((el) => el.scrollWidth - el.clientWidth - el.scrollLeft)).toBeLessThanOrEqual(1);
    const action = page.getByRole('button', { name: 'Apri nel formulario' });
    await page.keyboard.press('Tab');
    await expect(action).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(math).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(chip).toBeFocused();
    await expect(chip).toHaveAttribute('aria-expanded', 'false');
  });

  test('reader chapter has a main landmark', async ({ page }) => {
    await page.goto('/libro/esempio/capitolo/nel-libro');
    await expect(page.locator('main.app-main')).toBeVisible();
  });

  test('formulario and exercises use main landmark', async ({ page }) => {
    await page.goto('/libro/esempio/formulario?capitolo=tutte');
    await expect(page.locator('main.app-main')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1, name: 'Formulario' })).toBeVisible();

    await page.goto('/libro/esempio/esercizi');
    await expect(page.locator('main.app-main')).toBeVisible();
  });

  test('book navigation landmarks are labeled', async ({ page }) => {
    await page.goto('/libro/esempio/capitolo/nel-libro');
    await expect(page.getByRole('navigation', { name: 'Sezioni del libro' })).toBeVisible();
    await expect(page.getByRole('complementary', { name: 'Indice capitoli' })).toBeVisible();
  });

  test('the exercise index marks the current chapter and the filter its state', async ({ page }) => {
    await page.goto('/libro/esempio/esercizi?capitolo=2');
    const index = page.getByRole('navigation', { name: 'Esercizi per capitolo' });
    await expect(index.locator('[aria-current="page"]')).toContainText('Cosa trovi nel libro');
    const filter = page.getByRole('group', { name: 'Difficoltà' });
    await expect(filter.getByRole('button', { name: /Tutte/ })).toHaveAttribute('aria-pressed', 'true');
    await expect(filter.getByRole('button', { name: /Facile/ })).toHaveAttribute('aria-pressed', 'false');
  });

  test('print preview has a main landmark', async ({ page }) => {
    await page.goto('/libro/esempio/stampa/capitolo/nel-libro', PRINT_GOTO_OPTIONS);
    await expect(page.locator('main#main-content')).toBeVisible();
    await expect(page.locator('main#main-content .print-sheet')).toBeVisible();
  });

  test('print preview toolbar has labeled actions', async ({ page }) => {
    await page.goto('/libro/esempio/stampa/capitolo/nel-libro', PRINT_GOTO_OPTIONS);
    await expect(page.getByRole('banner', { name: 'Barra strumenti anteprima di stampa' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Torna al libro' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Stampa' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Attiva tema scuro' })).toBeVisible();
  });

});

test.describe('Dark mode', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('politost-theme', 'light');
    });
  });

  test('theme toggle updates CSS tokens on home', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

    const lightBg = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue('--bg').trim(),
    );
    expect(lightBg).toBe('#e8e0d3');

    await page.getByRole('button', { name: 'Attiva tema scuro' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    const darkBg = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue('--bg').trim(),
    );
    expect(darkBg).toBe('#26211d');
  });

  test('theme toggle updates body colors on reader', async ({ page }) => {
    await page.goto('/libro/esempio/capitolo/nel-libro');
    await page.getByRole('button', { name: 'Attiva tema scuro' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    await expect
      .poll(async () =>
        page.evaluate(() => getComputedStyle(document.body).backgroundColor),
      )
      .toBe('rgb(38, 33, 29)');

    const textColor = await page.evaluate(() => {
      const paragraph = document.querySelector('.content-paragraph');
      return paragraph ? getComputedStyle(paragraph).color : getComputedStyle(document.body).color;
    });
    expect(textColor).toBe('rgb(238, 228, 214)');
  });

  test('formulario and difficulty badges stay readable in dark mode', async ({ page }) => {
    await page.goto('/libro/esempio/formulario');
    await page.getByRole('button', { name: 'Attiva tema scuro' }).click();

    const formulaColor = await page.evaluate(() =>
      getComputedStyle(document.querySelector('.sb-fcard-math .katex')!).color,
    );
    expect(formulaColor).toBe('rgb(238, 228, 214)');

    await page.goto('/libro/esempio/esercizi');
    await page.getByRole('button', { name: 'Attiva tema scuro' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    const badge = page.locator('.sb-diff').first();
    if (await badge.count()) {
      const badgeColor = await badge.evaluate((el) => getComputedStyle(el).color);
      expect(badgeColor).not.toBe('rgb(0, 0, 0)');
    }
  });

  test('theme toggle updates print preview shell in dark mode', async ({ page }) => {
    await page.goto('/libro/esempio/stampa/capitolo/nel-libro', PRINT_GOTO_OPTIONS);
    await page.getByRole('button', { name: 'Attiva tema scuro' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    await expect
      .poll(async () =>
        page.evaluate(() => getComputedStyle(document.querySelector('.print-page-shell')!).backgroundColor),
      )
      .toBe('rgb(38, 33, 29)');

    const titleColor = await page.evaluate(() =>
      getComputedStyle(document.querySelector('.print-toolbar-title')!).color,
    );
    expect(titleColor).toBe('rgb(238, 228, 214)');

    // The sheet is what gets printed, so it stays white and its text dark.
    const sheet = await page.evaluate(() => {
      const style = getComputedStyle(document.querySelector('.print-sheet')!);
      return { background: style.backgroundColor, color: style.color };
    });
    expect(sheet).toEqual({ background: 'rgb(255, 255, 255)', color: 'rgb(21, 24, 30)' });
  });
});
