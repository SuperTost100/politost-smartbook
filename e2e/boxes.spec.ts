import { test, expect } from '@playwright/test';
import { BOXES_BOOK, openTestBook } from './helpers/books';
import { preparePlatformShell, PRINT_GOTO_OPTIONS } from './helpers/platform';

const chapter = `/libro/${BOXES_BOOK.id}/capitolo/riquadri`;
/** The printed text column: A4 less the 18 mm side margins, in CSS px. */
const PRINT_COLUMN = Math.floor((174 * 96) / 25.4);

test.describe('Boxes in chapter text', () => {
  test.beforeEach(async ({ page }) => {
    await preparePlatformShell(page);
    await openTestBook(page, BOXES_BOOK);
    await page.goto(chapter);
    await expect(page.locator('.sb-box').first()).toBeVisible();
  });

  test('each box is a group named by its kind, number and name', async ({ page }) => {
    const definition = page.getByRole('group', { name: 'Definizione 1.1 palla', exact: true });
    await expect(definition).toHaveAttribute('id', 'definizione-1.1');
    await expect(definition).toHaveClass(/sb-box--tinted/);
    const theorem = page.getByRole('group', { name: 'Teorema 1.2 di Weierstrass', exact: true });
    await expect(theorem).toHaveAttribute('id', 'teorema-1.2');
    // A lemma shares the theorems' numbering, so it shares their id prefix.
    await expect(page.getByRole('group', { name: 'Lemma 1.3', exact: true })).toHaveAttribute('id', 'teorema-1.3');
    await expect(page.getByRole('group', { name: 'Esempio 1.1', exact: true })).toHaveClass(/sb-box--line/);
    await expect(page.getByRole('group', { name: 'Errore tipico 1.1', exact: true })).toHaveAttribute('id', 'errore-1.1');
    await expect(page.getByRole('group', { name: 'Osservazione', exact: true })).not.toHaveAttribute('id');

    // The formula keeps its plate and number inside the theorem, without the label that repeats the title.
    const formula = theorem.locator('#formula-1\\.1');
    await expect(formula.locator('.sb-formula-num')).toHaveText('(1.1)');
    await expect(formula.locator('.sb-formula-label')).toHaveCount(0);
    // The number of a box is never a bare chip: it sits in the label after the word.
    await expect(theorem.locator('.sb-box-label')).toHaveText('Teorema 1.2');
  });

  test('the proof is open, and closes and opens again from the keyboard', async ({ page }) => {
    const proof = page.locator('#teorema-1\\.2 details.sb-box-proof');
    const toggle = proof.locator('summary');
    const body = proof.getByText('Si usa la compattezza');
    await expect(body).toBeVisible();

    await toggle.focus();
    await expect(toggle).toHaveCSS('outline-style', 'solid');
    await page.keyboard.press('Enter');
    await expect(body).toBeHidden();
    await expect(toggle).toContainText('Mostra');
    await page.keyboard.press('Space');
    await expect(body).toBeVisible();
    await expect(toggle).toContainText('Nascondi');
  });

  test('on a phone a wide formula in a box scrolls inside the box, numbered or in a proof, with a Tab stop', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 740 });
    // The formula in the text of a theorem, a numbered one, and one in the proof under it.
    const formulas = [
      page.locator('#teorema-1\\.4 .sb-box-body [data-wide]'),
      page.locator('#teorema-1\\.5 .sb-box-main [data-wide]'),
      page.locator('#teorema-1\\.5 .sb-box-proof [data-wide]'),
    ];
    const proof = page.locator('#teorema-1\\.5 details.sb-box-proof');
    const check = async () => {
      for (const formula of formulas) {
        await formula.scrollIntoViewIfNeeded();
        await expect(formula).toHaveAttribute('tabindex', '0');
        await expect(formula).toHaveAttribute('aria-label', /^Formula/);
        const found = await formula.evaluate((el) => {
          const rect = el.getBoundingClientRect();
          // Ancestors that cut what overflows them. The formula itself may reach past its scroll box,
          // which scrolls to it; past that box, nothing may reach out of an ancestor that clips.
          const cut: string[] = [];
          const reach = (box: Element, r0: { left: number; right: number }, stopAtScroll: boolean) => {
            for (let a = box.parentElement; a; a = a.parentElement) {
              const style = getComputedStyle(a);
              if (stopAtScroll && /auto|scroll/.test(style.overflowX)) return a;
              if (!/hidden|clip/.test(`${style.overflowX} ${style.overflowY}`)) continue;
              const r = a.getBoundingClientRect();
              if (r0.left < r.left - 0.5 || r0.right > r.right + 0.5) cut.push(a.className || a.tagName);
            }
            return null;
          };
          // The ink of the formula: its line is as wide as the column, its parts as wide as they are drawn.
          const math = el.querySelector('.katex-html')!;
          const parts = [...math.children].map((part) => part.getBoundingClientRect());
          const ink = { left: Math.min(...parts.map((r) => r.left)), right: Math.max(...parts.map((r) => r.right)) };
          // The first box that scrolls around the formula must be the one with the Tab stop.
          const scroller = reach(math, ink, true);
          reach(el, rect, false);
          const scrollable = /auto|scroll/.test(getComputedStyle(el).overflowX);
          el.scrollLeft = 40;
          const scrolled = el.scrollLeft;
          el.scrollLeft = 0;
          return {
            wider: el.scrollWidth > el.clientWidth + 1,
            scrollable,
            scrolled,
            focusableScrolls: scroller === el,
            cut,
            inViewport: rect.left >= 0 && rect.right <= innerWidth,
          };
        });
        expect(found).toEqual({ wider: true, scrollable: true, scrolled: 40, focusableScrolls: true, cut: [], inViewport: true });
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    };
    await check();
    // Closed and opened again, after the phone turned while it was closed.
    await proof.locator('summary').click();
    await page.setViewportSize({ width: 740, height: 375 });
    await page.setViewportSize({ width: 375, height: 740 });
    await proof.locator('summary').click();
    await check();

    // The focused formula scrolls from the keyboard.
    const first = formulas[0];
    await first.focus();
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => first.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
  });

  test('a formula reference inside a box opens its popover', async ({ page }) => {
    await page.locator('#teorema-1\\.2 .sb-fref-chip').click();
    await expect(page.locator('.sb-fref-pop')).toBeVisible();
    await expect(page.locator('.sb-fref-pop')).toContainText('1.1');
  });
});

test.describe('Boxes in print', () => {
  test.beforeEach(async ({ page }) => {
    await preparePlatformShell(page);
    await openTestBook(page, BOXES_BOOK);
  });

  test('the print route draws the boxes, with every proof open and wide formulas fitted to the box', async ({ page }) => {
    // Opened on a phone: the box's padding must still come off the printed column.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/libro/${BOXES_BOOK.id}/stampa/capitolo/riquadri`, PRINT_GOTO_OPTIONS);
    await expect(page.getByRole('button', { name: 'Stampa o salva PDF' })).toBeEnabled({ timeout: 30_000 });
    const sheet = page.locator('.print-sheet');
    await expect(sheet.locator('.sb-box--tinted[data-box="definition"] .sb-box-label')).toHaveText('Definizione 1.1');
    await expect(sheet.locator('#teorema-1\\.2 .sb-box-proof')).toContainText('Si usa la compattezza');
    await expect(sheet.locator('details, summary')).toHaveCount(0);
    // The label row stays with the first lines.
    await expect(sheet.locator('.sb-box-head').first()).toHaveCSS('break-after', 'avoid');

    // In print media the sheet takes the viewport's width: make it the printed column.
    await page.emulateMedia({ media: 'print' });
    await page.setViewportSize({ width: PRINT_COLUMN, height: 900 });
    const fit = await sheet.locator('#teorema-1\\.4').evaluate((box) => {
      const main = box.querySelector('.sb-box-main')!;
      const style = getComputedStyle(main);
      const column = main.getBoundingClientRect().width - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
        - parseFloat(style.borderLeftWidth) - parseFloat(style.borderRightWidth);
      const formula = box.querySelector('.katex-display > .katex .katex-html')!.getBoundingClientRect().width;
      return { column, formula };
    });
    expect(fit.formula).toBeGreaterThan(0);
    expect(fit.formula).toBeLessThanOrEqual(fit.column + 1);
    expect(fit.column).toBeLessThan(PRINT_COLUMN - 20);
  });
});
