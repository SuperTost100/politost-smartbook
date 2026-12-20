import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  detectPrintDialog,
  fetchServerPdf,
  forgetPrintsToPdf,
  looksLikePdf,
  pdfFileName,
  pdfServerUrl,
  printsToPdf,
  rememberPrintsToPdf,
  type PrintDialogSignals,
} from './printFallback.ts';

/** Signals driven by the test: `open()` is the browser's beforeprint, `elapse()` the end of the wait. */
function fakeSignals() {
  let onOpen: (() => void) | null = null;
  let done: (() => void) | null = null;
  let waited: number | null = null;
  const signals: PrintDialogSignals = {
    listen(fn) {
      onOpen = fn;
      return () => {
        onOpen = null;
      };
    },
    wait(ms, fn) {
      waited = ms;
      done = fn;
      return () => {
        done = null;
      };
    },
  };
  return {
    signals,
    open: () => onOpen?.(),
    elapse: () => done?.(),
    listening: () => onOpen !== null,
    waited: () => waited,
  };
}

test('a dialog that opens inside window.print() answers at once, without the wait', async () => {
  const fake = fakeSignals();
  let printed = 0;
  const opened = await detectPrintDialog(() => {
    printed += 1;
    fake.open();
  }, fake.signals, 1500);
  assert.equal(opened, true);
  assert.equal(printed, 1);
  assert.equal(fake.waited(), null);
  assert.equal(fake.listening(), false);
});

test('a dialog that shows itself during the wait counts, and the wait is the one asked for', async () => {
  const fake = fakeSignals();
  const result = detectPrintDialog(() => {}, fake.signals, 1234);
  assert.equal(fake.waited(), 1234);
  fake.open();
  assert.equal(await result, true);
});

test('no sign before the wait ends means no dialog, and a late sign changes nothing', async () => {
  const fake = fakeSignals();
  const result = detectPrintDialog(() => {}, fake.signals);
  fake.elapse();
  fake.open();
  assert.equal(await result, false);
  assert.equal(fake.listening(), false);
});

test('a print that throws opened nothing', async () => {
  const fake = fakeSignals();
  assert.equal(await detectPrintDialog(() => { throw new Error('blocked'); }, fake.signals), false);
});

test('the server address drops return, adds the book version and keeps the other options', () => {
  assert.equal(
    pdfServerUrl('/reader/', 'fisica-1', 'capitolo/cap-3', 'esercizi=5&return=%2Flibro%2Ffisica-1&soluzioni=0', '2.1.0'),
    '/reader/pdf/libro/fisica-1/stampa/capitolo/cap-3?esercizi=5&soluzioni=0&v=2.1.0',
  );
  assert.equal(pdfServerUrl('/', 'esempio', 'libro', 'return=%2F', undefined), '/pdf/libro/esempio/stampa/libro');
  assert.equal(pdfServerUrl('/', 'a b', 'capitolo/x?y', '', '1'), '/pdf/libro/a%20b/stampa/capitolo/x%3Fy?v=1');
});

test('only a PDF with the PDF type and the %PDF signature is accepted', () => {
  const pdf = new TextEncoder().encode('%PDF-1.7\n');
  assert.equal(looksLikePdf('application/pdf', pdf), true);
  assert.equal(looksLikePdf('application/pdf; charset=binary', pdf), true);
  assert.equal(looksLikePdf('text/html', pdf), false);
  assert.equal(looksLikePdf('application/pdf', new TextEncoder().encode('<!doctype html>')), false);
  assert.equal(looksLikePdf(null, pdf), false);
});

test('the server PDF falls through on a 404 or an HTML page, and is returned when it is a PDF', async () => {
  const answer = (status: number, type: string, body: string) => (async () =>
    new Response(body, { status, headers: { 'content-type': type } })) as unknown as typeof fetch;
  assert.equal(await fetchServerPdf('/pdf', { fetchImpl: answer(404, 'text/plain', 'no') }), null);
  assert.equal(await fetchServerPdf('/pdf', { fetchImpl: answer(200, 'text/html', '<html>') }), null);
  const failing = (async () => { throw new TypeError('offline'); }) as unknown as typeof fetch;
  assert.equal(await fetchServerPdf('/pdf', { fetchImpl: failing }), null);
  const blob = await fetchServerPdf('/pdf', { fetchImpl: answer(200, 'application/pdf', '%PDF-1.4 x') });
  assert.equal(blob?.type, 'application/pdf');
  assert.equal(await blob?.text(), '%PDF-1.4 x');
});

test('a slow server times out into the phone PDF', async () => {
  const hanging = ((_url: string, init?: RequestInit) =>
    new Promise((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))))) as unknown as typeof fetch;
  assert.equal(await fetchServerPdf('/pdf', { fetchImpl: hanging, timeoutMs: 10 }), null);
});

test('the file name is the page title without characters a file system refuses', () => {
  assert.equal(pdfFileName('Fisica 1 · Capitolo 3. Moto: leggi/forze'), 'Fisica 1 · Capitolo 3. Moto- leggi-forze.pdf');
  assert.equal(pdfFileName('  '), 'Stampa.pdf');
});

afterEach(() => {
  forgetPrintsToPdf();
  delete (globalThis as Record<string, unknown>).localStorage;
});

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key) => data.get(key) ?? null,
    key: (index) => [...data.keys()][index] ?? null,
    removeItem: (key) => void data.delete(key),
    setItem: (key, value) => void data.set(key, String(value)),
  };
}

test('the browser that opened no dialog is remembered, and forgotten when it prints', () => {
  const store = memoryStorage();
  Object.defineProperty(globalThis, 'localStorage', { value: store, configurable: true });
  assert.equal(printsToPdf(), false);
  rememberPrintsToPdf();
  assert.equal(store.getItem('politost-print-pdf'), '1');
  assert.equal(printsToPdf(), true);
  forgetPrintsToPdf();
  assert.equal(store.getItem('politost-print-pdf'), null);
  assert.equal(printsToPdf(), false);
});

test('with storage blocked the browser is remembered for this page', () => {
  Object.defineProperty(globalThis, 'localStorage', {
    get: () => {
      throw new DOMException('The operation is insecure.', 'SecurityError');
    },
    configurable: true,
  });
  rememberPrintsToPdf();
  assert.equal(printsToPdf(), true);
  forgetPrintsToPdf();
  assert.equal(printsToPdf(), false);
});
