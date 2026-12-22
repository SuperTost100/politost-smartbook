import { test, expect } from '@playwright/test';
import { openTestBook, type TestBook } from './helpers/books';
import { preparePlatformShell, PRINT_GOTO_OPTIONS } from './helpers/platform';

const LONG = 'numeri complessi, forma trigonometrica e radici ennesime';
const filler = 'Una riga di testo che occupa spazio, come in un vero capitolo del libro. '.repeat(40);

const BOOK: TestBook = {
  id: 'link',
  title: 'Libro con i link',
  chapters: [
    {
      id: 'primo', number: 1, title: 'Primo',
      markdown: `---\nchapter: 1\ntitle: Primo\n---\n\n## p1 | Rimandi\n\n${filler}\n\nPer il calcolo si veda [${LONG}](ref:chapter/2#p2). Poi si torna qui, si veda il [formulario](ref:formula/2.1) e anche il [capitolo che manca](ref:chapter/9#p1).\n\n${filler}\n\n## p2 | Fine\n\n${filler}\n`,
    },
    {
      id: 'secondo', number: 2, title: 'Secondo',
      markdown: `---\nchapter: 2\ntitle: Secondo\n---\n\n## p1 | Inizio\n\n${filler}\n\n## p2 | Radici\n\n${filler}\n\n:::formula{id="2.1" label="Radice"}\n$$z^n = w$$\n:::\n\n${filler}\n\n${filler}\n\nSi rilegga [questo paragrafo](ref:chapter/2#p2).\n`,
    },
  ],
  esercizi: '---\ntype: esercizi\n---\n\n:::exercise{id="E1.1" chapter="1" difficulty="facile"}\n## Domanda\nSi usi il [paragrafo sulle radici](ref:chapter/2#p2).\n\n:::hint\nSi veda il [testo delle radici](ref:chapter/2#p2).\n:::\n\n:::solution\nFa 2.\n:::\n:::\n',
};

test.describe('In-book links in the text', () => {
  test.beforeEach(async ({ page }) => {
    await preparePlatformShell(page);
    // Opens on the first chapter.
    await openTestBook(page, BOOK);
  });

  test('a link longer than the line breaks like the words around it', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const link = page.locator('.smartbook-ref', { hasText: LONG });
    await link.scrollIntoViewIfNeeded();
    const lines = await link.evaluate((el) => {
      const range = document.createRange();
      const stop = document.createTreeWalker(el.closest('.content-paragraph, p')!, NodeFilter.SHOW_TEXT);
      stop.currentNode = el;
      let node = stop.nextNode();
      while (node && el.contains(node)) node = stop.nextNode();
      range.setStart(node!, 0);
      range.setEnd(node!, 1);
      const own = [...el.getClientRects()].map((r) => ({ top: r.top, bottom: r.bottom, right: r.right }));
      const dot = range.getBoundingClientRect();
      return { own, dot: { text: range.toString(), top: dot.top, bottom: dot.bottom, left: dot.left } };
    });
    expect(lines.own.length).toBeGreaterThan(1);
    const last = lines.own.at(-1)!;
    // The full stop follows the last word, on its line.
    expect(lines.dot.text).toBe('.');
    expect(lines.dot.top).toBeLessThan(last.bottom);
    expect(lines.dot.bottom).toBeGreaterThan(last.top);
    expect(Math.abs(lines.dot.left - last.right)).toBeLessThanOrEqual(1);
  });

  test('a link is a real address: Enter follows it, Back returns, Ctrl+click opens a tab', async ({ page, context }) => {
    const link = page.getByRole('link', { name: LONG });
    await expect(link).toHaveAttribute('href', '/libro/link/capitolo/secondo#p2');
    await expect(page.locator('.smartbook-ref', { hasText: 'formulario' })).toHaveAttribute('href', '/libro/link/formulario#formula-2.1');

    const opened = context.waitForEvent('page');
    await link.click({ modifiers: ['ControlOrMeta'] });
    const tab = await opened;
    await expect(tab).toHaveURL(/\/capitolo\/secondo#p2$/);
    await expect(tab.locator('#p2')).toBeInViewport();
    await tab.close();
    await expect(page).toHaveURL(/\/capitolo\/primo$/);

    // In this tab the app moves by itself, without loading the page again.
    await page.evaluate(() => Object.assign(window, { sameLoad: true }));
    const top = () => link.evaluate((el) => Math.round(el.getBoundingClientRect().top));
    await link.focus();
    const before = await top();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/capitolo\/secondo#p2$/);
    await expect(page.locator('#p2')).toBeInViewport();
    expect(await page.evaluate(() => 'sameLoad' in window)).toBe(true);
    await page.goBack();
    await expect(page).toHaveURL(/\/capitolo\/primo$/);
    await expect.poll(async () => Math.abs((await top()) - before)).toBeLessThanOrEqual(2);
  });

  test('Back undoes a link to the address already open', async ({ page }) => {
    await page.goto('/libro/link/capitolo/secondo#p2');
    const link = page.getByRole('link', { name: 'questo paragrafo' });
    await link.scrollIntoViewIfNeeded();
    // A reader's own scroll, so the place is saved.
    await page.mouse.move(600, 400);
    await page.mouse.wheel(0, 50);
    await page.waitForTimeout(400);
    await link.click();
    await expect(page.locator('#p2 h2')).toBeInViewport();
    await expect(link).not.toBeInViewport();
    await page.goBack();
    await expect(link).toBeInViewport();
    await expect(page).toHaveURL(/\/capitolo\/secondo#p2$/);
  });

  test('exercises and their hints link the text too', async ({ page }) => {
    await page.goto('/libro/link/esercizi?capitolo=1');
    await page.getByRole('button', { name: 'Mostra suggerimento' }).click();
    await expect(page.getByRole('link', { name: 'testo delle radici' })).toHaveAttribute('href', '/libro/link/capitolo/secondo#p2');
    await page.getByRole('link', { name: 'paragrafo sulle radici' }).click();
    await expect(page).toHaveURL(/\/capitolo\/secondo#p2$/);
    await expect(page.locator('#p2 h2')).toBeInViewport();
  });

  test('a chapter the book does not have is plain text', async ({ page }) => {
    await expect(page.getByText('capitolo che manca')).toBeVisible();
    await expect(page.getByRole('link', { name: 'capitolo che manca' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'capitolo che manca' })).toHaveCount(0);
  });

  test('print keeps its own links', async ({ page }) => {
    await page.goto('/libro/link/stampa/capitolo/primo', PRINT_GOTO_OPTIONS);
    const link = page.locator('.print-sheet .smartbook-ref', { hasText: LONG });
    await expect(link).toHaveAttribute('data-print-ref', 'chapter/2#p2');
    await expect(link.locator('.smartbook-ref-target')).toHaveText('§2.2');
  });
});
