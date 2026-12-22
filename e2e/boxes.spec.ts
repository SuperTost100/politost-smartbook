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

  test('the proof is folded, and opens and closes again from the keyboard', async ({ page }) => {
    const proof = page.locator('#teorema-1\\.2 details.sb-box-fold');
    const toggle = proof.locator('summary');
    const body = proof.getByText('Si usa la compattezza');
    await expect(body).toBeHidden();
    await expect(toggle).toContainText('Mostra');

    await toggle.focus();
    await expect(toggle).toHaveCSS('outline-style', 'solid');
    await page.keyboard.press('Enter');
    await expect(body).toBeVisible();
    await expect(toggle).toContainText('Nascondi');
    await page.keyboard.press('Space');
    await expect(body).toBeHidden();
  });

  test('an example shows its statement and folds its solution; an example without the block shows whole', async ({ page }) => {
    const solved = page.getByRole('group', { name: 'Esempio 1.2 un esempio svolto', exact: true });
    await expect(solved.getByText('Si calcoli la velocità.')).toBeVisible();
    const solution = solved.locator('details.sb-box-fold[data-fold="solution"]');
    await expect(solution.locator('summary')).toHaveText(/^Svolgimento/);
    await expect(solution.getByText('Si parte dalla definizione')).toBeHidden();
    await solution.locator('summary').click();
    await expect(solution.getByText('Si parte dalla definizione')).toBeVisible();

    const old = page.getByRole('group', { name: 'Esempio 1.1', exact: true });
    await expect(old.getByText('Un esempio.')).toBeVisible();
    await expect(old.locator('details')).toHaveCount(0);
  });

  test('"Apri tutto" opens every fold of its section and "Chiudi tutto" closes them, without changing the setting', async ({ page }) => {
    const section = page.locator('#p2');
    const folds = section.locator('details.sb-box-fold');
    await expect(folds).toHaveCount(2);
    await expect(page.getByRole('button', { name: 'Apri tutto' })).toHaveCount(2);
    const button = section.getByRole('button', { name: 'Apri tutto' });
    await button.focus();
    await page.keyboard.press('Enter');
    for (const fold of await folds.all()) await expect(fold).toHaveAttribute('open', '');
    await expect(section.getByRole('button', { name: 'Chiudi tutto' })).toBeFocused();
    // The other section is left as it was.
    await expect(page.locator('#p1 details.sb-box-fold').first()).not.toHaveAttribute('open', '');
    // One closed by hand turns the button back to "Apri tutto".
    await folds.first().locator('summary').click();
    await expect(section.getByRole('button', { name: 'Apri tutto' })).toBeVisible();
    await section.getByRole('button', { name: 'Apri tutto' }).click();
    await section.getByRole('button', { name: 'Chiudi tutto' }).click();
    for (const fold of await folds.all()) await expect(fold).not.toHaveAttribute('open', '');
    await expect(page.getByRole('button', { name: 'Dimostrazioni e svolgimenti aperti' })).toHaveAttribute('aria-pressed', 'false');
    const box = await section.getByRole('button', { name: 'Apri tutto' }).boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
  });

  test('the setting "Aperti" opens the section at once and is remembered after a reload', async ({ page }) => {
    const setting = page.getByRole('button', { name: 'Dimostrazioni e svolgimenti aperti' });
    const folds = page.locator('details.sb-box-fold');
    await setting.click();
    await expect(setting).toHaveAttribute('aria-pressed', 'true');
    for (const fold of await folds.all()) await expect(fold).toHaveAttribute('open', '');
    await expect(page.getByRole('button', { name: 'Chiudi tutto' })).toHaveCount(2);

    await page.reload();
    await expect(folds.first()).toBeAttached();
    for (const fold of await folds.all()) await expect(fold).toHaveAttribute('open', '');
    await setting.click();
    await expect(setting).toHaveAttribute('aria-pressed', 'false');
    for (const fold of await folds.all()) await expect(fold).not.toHaveAttribute('open', '');
  });

  test('where the index is a drawer, the setting is under the index and changes the chapter behind it', async ({ page }) => {
    const button = page.getByRole('button', { name: 'Dimostrazioni e svolgimenti aperti' });
    await page.setViewportSize({ width: 1024, height: 740 });
    await expect(button).toBeVisible();
    await page.setViewportSize({ width: 375, height: 740 });
    await expect(button).toHaveCount(0);

    await page.getByRole('button', { name: 'Apri indice capitoli' }).click();
    const drawer = page.getByRole('dialog');
    const setting = drawer.getByRole('radiogroup', { name: 'Dimostrazioni e svolgimenti' });
    // Under the part of the drawer that scrolls, so a long index never hides it.
    await page.addStyleTag({ content: '.sb-drawer .sb-toc { min-height: 3000px; }' });
    await expect(setting).toBeInViewport({ ratio: 1 });
    await expect(setting.getByRole('radio', { name: 'Chiusi' })).toBeChecked();

    const folds = page.locator('details.sb-box-fold');
    await setting.getByText('Aperti').click();
    for (const fold of await folds.all()) await expect(fold).toHaveAttribute('open', '');
    await expect(drawer).toBeVisible();
    await page.keyboard.press('ArrowLeft');
    await expect(setting.getByRole('radio', { name: 'Chiusi' })).toBeFocused();
    for (const fold of await folds.all()) await expect(fold).not.toHaveAttribute('open', '');
    await page.keyboard.press('ArrowRight');
    await expect(setting.getByRole('radio', { name: 'Aperti' })).toBeChecked();
    await page.reload();
    await expect(folds.first()).toHaveAttribute('open', '');

    // Only chapters have it.
    await page.goto('/libro/esempio/formulario');
    await page.getByRole('button', { name: 'Apri indice formule' }).click();
    await expect(drawer).toBeVisible();
    await expect(setting).toHaveCount(0);
  });

  test('changing the setting keeps the text at the top of the screen where it is', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 740 });
    // Without the browser's own scroll anchoring, which Safari does not have. Room below, so the text can reach the top.
    await page.addStyleTag({ content: '* { overflow-anchor: none !important; } body { padding-bottom: 2000px; }' });
    const line = page.getByText('Si calcoli la velocità.');
    await line.evaluate((el) => window.scrollBy({ top: el.getBoundingClientRect().top - 90, behavior: 'instant' }));
    const top = () => line.evaluate((el) => Math.round(el.getBoundingClientRect().top));
    const before = await top();
    await page.getByRole('button', { name: 'Apri indice capitoli' }).click();
    await page.getByRole('dialog').getByText('Aperti').click();
    await expect(page.locator('#teorema-1\\.2 details.sb-box-fold')).toHaveAttribute('open', '');
    // A page scrolls by whole pixels.
    expect(Math.abs((await top()) - before)).toBeLessThanOrEqual(1);

    // Reading inside a part that closes: its row stays on the screen, under the header.
    const solution = page.locator('details.sb-box-fold[data-fold="solution"]');
    await page.getByRole('dialog').press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
    await solution.getByText('e si sostituisce.').evaluate((el) => window.scrollBy({ top: el.getBoundingClientRect().top - 90, behavior: 'instant' }));
    await page.getByRole('button', { name: 'Apri indice capitoli' }).click();
    await page.getByRole('dialog').getByText('Chiusi').click();
    await expect(solution).not.toHaveAttribute('open', '');
    const row = await solution.evaluate((el) => el.getBoundingClientRect().top);
    expect(row).toBeGreaterThan(60);
    expect(row).toBeLessThan(120);
  });

  test('a second tab follows the setting and keeps its place', async ({ page, context }) => {
    const other = await context.newPage();
    await other.goto(chapter);
    // Without the browser's own scroll anchoring, as above.
    await other.addStyleTag({ content: '* { overflow-anchor: none !important; } body { padding-bottom: 2000px; }' });
    const line = other.getByText('Si calcoli la velocità.');
    await line.evaluate((el) => window.scrollBy({ top: el.getBoundingClientRect().top - 90, behavior: 'instant' }));
    const top = () => line.evaluate((el) => Math.round(el.getBoundingClientRect().top));
    const before = await top();
    const folds = other.locator('details.sb-box-fold');
    const setting = page.getByRole('button', { name: 'Dimostrazioni e svolgimenti aperti' });
    await setting.click();
    for (const fold of await folds.all()) await expect(fold).toHaveAttribute('open', '');
    expect(Math.abs((await top()) - before)).toBeLessThanOrEqual(1);
    await setting.click();
    for (const fold of await folds.all()) await expect(fold).not.toHaveAttribute('open', '');
    expect(Math.abs((await top()) - before)).toBeLessThanOrEqual(1);
  });

  test('a link to a formula inside a folded solution opens the solution and lands on the formula', async ({ page }) => {
    // From the formula sheet, inside the app: the browser's own fragment scroll never runs.
    await page.goto(`/libro/${BOXES_BOOK.id}/formulario`);
    await page.locator('a.sb-fcard-link[href$="#formula-1.3"]').click();
    const formula = page.locator('#formula-1\\.3');
    await expect(formula).toBeVisible();
    await expect(page.locator('details.sb-box-fold[data-fold="solution"]')).toHaveAttribute('open', '');
    await expect(formula).toBeInViewport();
    // The other folds stay as they were.
    await expect(page.locator('#teorema-1\\.2 details.sb-box-fold')).not.toHaveAttribute('open', '');
  });

  test('Back to a place inside an opened solution opens it again and shows the same text', async ({ page }) => {
    // Room below the chapter, so the solution's last line can sit at the top of the screen.
    await page.evaluate(() => { document.body.style.paddingBottom = '2000px'; });
    const solution = page.locator('details.sb-box-fold[data-fold="solution"]');
    await solution.locator('summary').click();
    const line = solution.getByText('e si sostituisce.');
    await line.evaluate((el) => window.scrollBy({ top: el.getBoundingClientRect().top - 90, behavior: 'instant' }));
    const before = await line.evaluate((el) => Math.round(el.getBoundingClientRect().top));
    // The place is saved once the scroll settles.
    await page.waitForTimeout(600);
    await page.getByRole('link', { name: 'Formulario' }).first().click();
    await expect(page).toHaveURL(/formulario/);
    await page.goBack();
    await expect(solution).toHaveAttribute('open', '');
    await expect.poll(() => line.evaluate((el) => Math.round(el.getBoundingClientRect().top))).toBe(before);
  });

  test('on a phone a wide formula in a box scrolls inside the box, numbered or in a proof, with a Tab stop', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 740 });
    // The formula in the text of a theorem, a numbered one, and one in the proof under it.
    const formulas = [
      page.locator('#teorema-1\\.4 .sb-box-body [data-wide]'),
      page.locator('#teorema-1\\.5 .sb-box-main [data-wide]'),
      page.locator('#teorema-1\\.5 .sb-box-fold [data-wide]'),
    ];
    const proof = page.locator('#teorema-1\\.5 details.sb-box-fold');
    await proof.locator('summary').click();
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
    await expect(sheet.locator('#teorema-1\\.2 .sb-box-fold')).toContainText('Si usa la compattezza');
    await expect(sheet.locator('details, summary')).toHaveCount(0);
    const solution = sheet.locator('#esempio-1\\.2 .sb-box-fold[data-fold="solution"]');
    await expect(solution.locator('.sb-box-label')).toHaveText('Svolgimento');
    await expect(solution).toContainText('Si parte dalla definizione');
    await expect(sheet.getByRole('button', { name: /Apri tutto|Chiudi tutto/ })).toHaveCount(0);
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
