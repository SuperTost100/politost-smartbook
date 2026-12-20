import { test, expect, type Page } from '@playwright/test';
import { preparePlatformShell, PRINT_GOTO_OPTIONS } from './helpers/platform';
import { openTestBook, type TestBook } from './helpers/books';

/**
 * A browser whose `window.print()` does nothing, as Arc Search on iOS (docs/Print.md, "Browser
 * support"): the print button makes a PDF and opens the share sheet. The share sheet is a stub that
 * keeps each file it is given.
 */

const PRINT = { name: 'Stampa o salva PDF' };
const BENVENUTO = '/libro/esempio/stampa/capitolo/benvenuto';

interface Shared {
  name: string;
  type: string;
  data: string;
}

interface Probe {
  __prints: number;
  __shares: Shared[];
  __shareFails: number;
}

/** No dialog and no print events; `navigator.share` keeps the files, after refusing the first `shareFails` calls as an expired tap. */
async function cannotPrint(page: Page, { shareFails = 0, printEvents = false } = {}) {
  await page.addInitScript(({ shareFails, printEvents }) => {
    const w = window as unknown as Probe;
    w.__prints = 0;
    w.__shares = [];
    w.__shareFails = shareFails;
    window.print = () => {
      w.__prints += 1;
      if (printEvents) for (const type of ['beforeprint', 'afterprint']) window.dispatchEvent(new Event(type));
    };
    Object.defineProperty(navigator, 'canShare', {
      configurable: true,
      value: (data?: ShareData) => Boolean(data?.files?.length),
    });
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: async ({ files }: ShareData) => {
        if (w.__shareFails > 0) {
          w.__shareFails -= 1;
          throw new DOMException('The tap has expired.', 'NotAllowedError');
        }
        const file = files![0];
        const bytes = new Uint8Array(await file.arrayBuffer());
        let binary = '';
        for (const b of bytes) binary += String.fromCharCode(b);
        w.__shares.push({ name: file.name, type: file.type, data: btoa(binary) });
      },
    });
  }, { shareFails, printEvents });
}

const shares = (page: Page) => page.evaluate(() => (window as unknown as Probe).__shares);
const prints = (page: Page) => page.evaluate(() => (window as unknown as Probe).__prints);
const bytesOf = (shared: Shared) => Buffer.from(shared.data, 'base64');
const pageCount = (pdf: Buffer) => (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) ?? []).length;

/** The server has no PDF, as on a host without the endpoint. Returns the addresses asked for. */
async function noServerPdf(page: Page): Promise<string[]> {
  const asked: string[] = [];
  await page.route('**/pdf/libro/**', (route) => {
    asked.push(route.request().url());
    return route.fulfill({ status: 404, contentType: 'text/plain', body: 'Not found' });
  });
  return asked;
}

/** One chapter of about four printed pages, with formulas and a web link. */
const LONG_CHAPTER: TestBook = {
  id: 'lungo-pdf',
  title: 'Lungo in PDF',
  chapters: [{
    id: 'lungo',
    number: 1,
    title: 'Un capitolo lungo',
    markdown: [
      '---', 'chapter: 1', 'title: Un capitolo lungo', '---', '',
      ...Array.from({ length: 8 }, (_, p) => [
        `## p${p + 1} | Paragrafo ${p + 1}`, '',
        Array.from({ length: 14 }, (_, l) => `Frase ${l + 1} del paragrafo ${p + 1}, con una formula $x_{${l}} = ${l}$ in mezzo al testo.`).join(' '), '',
        `$$E_{${p}} = m c^2 + ${p}$$`, '',
        p === 0 ? 'Il sito di [PoliTost](https://politost.it/) spiega il resto.\n' : '',
      ].join('\n')),
    ].join('\n'),
  }],
};

test.describe('Print where the browser cannot print', () => {
  // The service worker would answer the PDF request before the routes below see it.
  test.use({ serviceWorkers: 'block' });

  test.beforeEach(async ({ page }) => {
    await preparePlatformShell(page);
  });

  test.describe('on a phone with an Apple browser', () => {
    test.use({ viewport: { width: 375, height: 812 }, hasTouch: true });

    test('one tap on a long chapter shares a PDF the phone made, with several pages and its links', async ({ page }) => {
      test.setTimeout(120_000);
      await page.addInitScript(() => {
        Object.defineProperty(Navigator.prototype, 'vendor', { get: () => 'Apple Computer, Inc.' });
      });
      await cannotPrint(page);
      const asked = await noServerPdf(page);
      await openTestBook(page, LONG_CHAPTER);
      await page.goto('/libro/lungo-pdf/stampa/capitolo/lungo', PRINT_GOTO_OPTIONS);
      const button = page.getByRole('button', PRINT);
      await expect(button).toBeEnabled({ timeout: 30_000 });
      const before = await button.boundingBox();

      await button.click();
      // Safari prints only inside the tap: the print ran at once, and no dialog came.
      expect(await prints(page)).toBe(1);
      const busy = page.getByRole('button', { name: 'Preparo il PDF…' });
      await expect(busy).toBeVisible();
      // The button keeps its size, and the toolbar still fits the phone.
      const during = await busy.boundingBox();
      expect(during?.width).toBeCloseTo(before!.width, 0);
      expect(during!.x + during!.width).toBeLessThanOrEqual(375);
      await expect(page.locator('.print-toolbar [role="status"]')).toHaveText('Preparo il PDF…');

      await expect.poll(() => shares(page), { timeout: 90_000 }).toHaveLength(1);
      const [shared] = await shares(page);
      expect(shared.type).toBe('application/pdf');
      expect(shared.name).toBe('Lungo in PDF · Capitolo 1. Un capitolo lungo.pdf');
      const pdf = bytesOf(shared);
      expect(pdf.subarray(0, 4).toString('latin1')).toBe('%PDF');
      expect(pageCount(pdf)).toBeGreaterThanOrEqual(3);
      expect(pdf.toString('latin1')).toContain('/URI (https://politost.it/)');
      // A book of the catalog asked the server first, and was told no.
      expect(asked).toHaveLength(1);
      expect(asked[0]).toContain('/pdf/libro/lungo-pdf/stampa/capitolo/lungo');
      await expect(page.getByRole('button', PRINT)).toBeEnabled();
      // The browser is remembered.
      expect(await page.evaluate(() => localStorage.getItem('politost-print-pdf'))).toBe('1');
    });
  });

  test('the server\'s PDF is shared when it has one, asked for without the way back and with the book version', async ({ page }) => {
    await cannotPrint(page);
    const serverPdf = Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Kids [] /Count 0 >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n', 'latin1');
    const asked: string[] = [];
    await page.route('**/pdf/libro/**', (route) => {
      asked.push(route.request().url());
      return route.fulfill({ status: 200, contentType: 'application/pdf', body: serverPdf });
    });
    await page.goto(`${BENVENUTO}?soluzioni=0&return=%2Flibro%2Fesempio`, PRINT_GOTO_OPTIONS);
    await page.getByRole('button', PRINT).click();
    await expect.poll(() => shares(page), { timeout: 15_000 }).toHaveLength(1);
    expect(bytesOf((await shares(page))[0]).equals(serverPdf)).toBe(true);
    expect(asked).toHaveLength(1);
    const url = new URL(asked[0]);
    expect(url.pathname).toBe('/pdf/libro/esempio/stampa/capitolo/benvenuto');
    expect(url.searchParams.get('return')).toBeNull();
    expect(url.searchParams.get('soluzioni')).toBe('0');
    expect(url.searchParams.get('v')).toBeTruthy();
  });

  test('a remembered browser shares on one tap, without trying to print', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('politost-print-pdf', '1'));
    await cannotPrint(page);
    await noServerPdf(page);
    await page.goto(BENVENUTO, PRINT_GOTO_OPTIONS);
    await page.getByRole('button', PRINT).click();
    await expect.poll(() => shares(page), { timeout: 30_000 }).toHaveLength(1);
    expect(bytesOf((await shares(page))[0]).subarray(0, 4).toString('latin1')).toBe('%PDF');
    expect(await prints(page)).toBe(0);
  });

  test('when the tap has expired by the time the PDF is ready, the button offers it and the next tap shares it', async ({ page }) => {
    await cannotPrint(page, { shareFails: 1 });
    await noServerPdf(page);
    await page.goto(BENVENUTO, PRINT_GOTO_OPTIONS);
    await page.getByRole('button', PRINT).click();
    const again = page.getByRole('button', { name: 'Stampa il PDF' });
    await expect(again).toBeEnabled({ timeout: 30_000 });
    await expect(page.locator('.print-toolbar [role="status"]')).toContainText('Il PDF è pronto');
    expect(await shares(page)).toHaveLength(0);
    await again.click();
    await expect.poll(() => shares(page)).toHaveLength(1);
    await expect(page.getByRole('button', PRINT)).toBeEnabled();
  });

  test('options changed while the dialog is awaited give the PDF of the new document', async ({ page }) => {
    await cannotPrint(page);
    const asked = await noServerPdf(page);
    await page.goto('/libro/esempio/stampa/capitolo/nel-libro', PRINT_GOTO_OPTIONS);
    await page.getByRole('button', PRINT).click();
    // Before the wait for a dialog ends: the document grows by the chapter's exercises.
    await page.getByRole('switch', { name: 'Esercizi alla fine del capitolo' }).click();
    await expect(page).toHaveURL(/esercizi=/);
    await expect.poll(() => shares(page), { timeout: 30_000 }).toHaveLength(1);
    const pdf = bytesOf((await shares(page))[0]).toString('latin1');
    // The PDF is of the document with the exercises, asked for and drawn once it was complete.
    expect(new URL(asked.at(-1)!).searchParams.get('esercizi')).toBeTruthy();
    // Its pages are images, but its links name the document they were drawn from.
    expect(pdf).toContain('esercizi=tutti');
  });

  test('a PDF made in advance and dropped when the options changed is made again after they change back', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('politost-print-pdf', '1'));
    await cannotPrint(page);
    const serverPdf = Buffer.from('%PDF-1.4\n%%EOF\n', 'latin1');
    const asked: string[] = [];
    await page.route('**/pdf/libro/**', (route) => {
      asked.push(route.request().url());
      return route.fulfill({ status: 200, contentType: 'application/pdf', body: serverPdf });
    });
    await page.goto('/libro/esempio/stampa/capitolo/nel-libro', PRINT_GOTO_OPTIONS);
    // The PDF made in advance, a second after the document was ready.
    await expect.poll(() => asked.length, { timeout: 15_000 }).toBe(1);
    await page.waitForTimeout(200);
    // Another document and back, faster than the next PDF in advance would start.
    const exercises = page.getByRole('switch', { name: 'Esercizi alla fine del capitolo' });
    await exercises.click();
    await expect(page).toHaveURL(/esercizi=/);
    await exercises.click();
    await expect(page).not.toHaveURL(/esercizi=/);
    await page.getByRole('button', PRINT).click();
    await expect.poll(() => shares(page), { timeout: 15_000 }).toHaveLength(1);
    await expect(page.getByRole('button', PRINT)).toBeEnabled();
  });

  test('a browser whose print opens a dialog prints as before: no PDF, nothing remembered', async ({ page }) => {
    await cannotPrint(page, { printEvents: true });
    const asked = await noServerPdf(page);
    await page.goto(BENVENUTO, PRINT_GOTO_OPTIONS);
    await page.getByRole('button', PRINT).click();
    await expect.poll(() => prints(page)).toBe(1);
    // Longer than the wait for a dialog.
    await page.waitForTimeout(2500);
    expect(await shares(page)).toHaveLength(0);
    expect(asked).toHaveLength(0);
    expect(await page.evaluate(() => localStorage.getItem('politost-print-pdf'))).toBeNull();
    await expect(page.getByRole('button', PRINT)).toBeEnabled();
  });
});
