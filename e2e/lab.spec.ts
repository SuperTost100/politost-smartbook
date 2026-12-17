import { readFileSync } from 'node:fs';
import { test, expect, type Page } from '@playwright/test';
import { preparePlatformShell } from './helpers/platform';

// vite preview ignores public/_headers, so the deployed CSP is added here: the lab must work under it.
const CSP = /Content-Security-Policy: (.+)/.exec(readFileSync('public/_headers', 'utf8'))![1].trim();

test.use({ serviceWorkers: 'block' });

async function typeCode(page: Page, code: string) {
  await page.locator('.monaco-editor .view-lines').click();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.press('Delete');
  await page.keyboard.insertText(code);
}

async function run(page: Page, code: string) {
  await typeCode(page, code);
  await page.getByRole('button', { name: 'Esegui' }).click();
  await expect(page.getByRole('button', { name: 'Esegui' })).toBeEnabled({ timeout: 60_000 });
  return page.locator('.sb-code-out pre');
}

test.describe('Lab', () => {
  test.beforeEach(async ({ page }) => {
    await preparePlatformShell(page);
    await page.route(/^http:\/\/127\.0\.0\.1:\d+\/(?!api\/)/, async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, headers: { ...response.headers(), 'content-security-policy': CSP } });
    });
    await page.goto('/libro/esempio/laboratorio');
    await expect(page.locator('.monaco-editor')).toBeVisible({ timeout: 30_000 });
  });

  test('runs Python under the deployed CSP and points errors at the student code', async ({ page }) => {
    await expect(await run(page, 'print("ciao")')).toHaveText('ciao');

    const output = await run(page, 'x = 1\ny = x / 0');
    await expect(output).toContainText('File "<laboratorio>", line 2');
    await expect(output).toContainText('ZeroDivisionError: division by zero');
    await expect(output).not.toContainText('_pyodide');

    // Code runs as written: a multi-line string keeps its text.
    await expect(await run(page, 's = """a\nb"""\nprint(repr(s))')).toHaveText("'a\\nb'");
  });

  test('a script stuck in a loop is stopped and the next one runs', async ({ page }) => {
    await run(page, 'print("pronto")');
    await expect(await run(page, 'while True:\n    pass')).toContainText('Tempo scaduto');
    await expect(await run(page, 'print("di nuovo")')).toHaveText('di nuovo');
  });

  test('switching script stops a running one, so the next run does not wait behind it', async ({ page }) => {
    await run(page, 'print("pronto")');
    await typeCode(page, 'while True:\n    pass');
    await page.getByRole('button', { name: 'Esegui' }).click();
    await page.getByRole('button', { name: /Area del cerchio/ }).click();
    await page.getByRole('button', { name: 'Esegui' }).click();
    // Well under the 10 s timeout: the loop was stopped, not waited out.
    await expect(page.locator('.sb-code-out pre')).toContainText('r = 1 m', { timeout: 6_000 });
  });

  test('code in the lab cannot reach the books stored on this browser', async ({ page }) => {
    // An imported book's ide.json could carry these snippets; the student only has to click Esegui.
    // Closed again, because an open connection would hold off a deletion.
    await page.evaluate(() => new Promise((resolve) => {
      const request = indexedDB.open('probe');
      request.onsuccess = () => resolve(request.result.close());
    }));
    // A worker started from a blob: URL would get its own, unmasked globals.
    const viaWorker = await run(page, [
      'import js',
      'from pyodide.ffi import to_js',
      'blob = js.Blob.new(to_js(["indexedDB.deleteDatabase(\'probe\')"]), js.Object.fromEntries(to_js([["type", "text/javascript"]])))',
      'js.Worker.new(js.URL.createObjectURL(blob))',
    ].join('\n'));
    await expect(viaWorker).toContainText('AttributeError');
    await page.waitForTimeout(1_500);
    expect(await page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name))).toContain('probe');
    const direct = await run(page, 'import js\nprint([getattr(js, n, None) for n in ["indexedDB", "caches", "Worker"]])');
    await expect(direct).toHaveText('[None, None, None]');
    // The getters on the prototype are the other way to them.
    const viaPrototype = await run(page, [
      'import js',
      'print([n for n in ["indexedDB", "caches"] if getattr(js.Object.getOwnPropertyDescriptor(js.WorkerGlobalScope.prototype, n), "get", None)])',
    ].join('\n'));
    await expect(viaPrototype).toHaveText('[]');
    await expect(await run(page, 'print("ancora")')).toHaveText('ancora');
  });

  test('numpy and matplotlib load from our origin and figures show under the output', async ({ page }) => {
    const cdn: string[] = [];
    page.on('request', (req) => {
      if (!req.url().startsWith('http://127.0.0.1')) cdn.push(req.url());
    });
    await page.getByRole('button', { name: /Grafico con numpy/ }).click();
    await page.getByRole('button', { name: 'Esegui' }).click();
    await expect(page.locator('.sb-code-out pre')).toContainText('Carico numpy e matplotlib');
    await expect(page.getByRole('button', { name: 'Esegui' })).toBeEnabled({ timeout: 90_000 });
    await expect(page.locator('.sb-code-out pre')).toContainText('Ampiezza massima dopo 5 s:');
    await expect(page.locator('.sb-code-out pre')).not.toContainText('non-interactive');
    const figure = page.getByRole('img', { name: 'Figura 1 prodotta dallo script' });
    await expect(figure).toBeVisible();
    expect(await figure.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(300);
    expect(cdn).toEqual([]);

    // Loaded once per worker: the next run starts at once, and old figures are gone.
    await expect(await run(page, 'import numpy as np\nprint(np.arange(4).sum())')).toHaveText('6');
    await expect(page.locator('.sb-code-figures img')).toHaveCount(0);

    // No indented lines: Monaco would add its own indentation to typed text.
    await run(page, 'import matplotlib.pyplot as plt\nplt.figure()\nplt.plot([0, 1])\nplt.figure()\nplt.plot([1, 0])\nprint("due")');
    await expect(page.locator('.sb-code-figures img')).toHaveCount(2);
  });

  test('MATLAB runs under the deployed CSP: loops, matrices, plots, and a stuck loop is stopped', async ({ page }) => {
    await page.getByRole('button', { name: /Stesso saluto in MATLAB/ }).click();
    await page.getByRole('button', { name: 'Esegui' }).click();
    await expect(page.getByRole('button', { name: 'Esegui' })).toBeEnabled({ timeout: 60_000 });
    await expect(page.locator('.sb-code-out pre')).toContainText('Ciao, Studente!');

    // No indented lines: Monaco would add its own indentation to typed text.
    await expect(await run(page, "s = 0;\nfor k = 1:10\ns = s + k^2;\nend\nA = [4 -1; -1 4];\nx = A\\[3; 3];\nfprintf('%d %g %g\\n', s, x(1), x(2));")).toHaveText('385 1 1');

    await run(page, "x = linspace(0, 2*pi, 50);\nplot(x, sin(x)); hold on; plot(x, cos(x), '--');\ntitle('seno e coseno'); legend('sin', 'cos');");
    const figure = page.getByRole('img', { name: 'Figura 1 prodotta dallo script' });
    await expect(figure).toBeVisible();
    expect(await figure.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(600);

    // Since numbl 0.4.22 a loop inside eval runs under the CSP too.
    await expect(await run(page, "eval('s = 0; for k = 1:5, s = s + k; end, disp(s)')")).toHaveText('15');
    await expect(await run(page, 'while true\nend')).toContainText('Tempo scaduto', { timeout: 20_000 });
    await expect(await run(page, "disp('di nuovo')")).toHaveText('di nuovo');
  });
});
