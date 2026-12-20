import assert from 'node:assert/strict';
import { test } from 'node:test';
import { contentDisposition, parsePdfRequest, pdfCacheKey, renderFailureStatus } from './worker.js';

const parse = (path, query = '') => parsePdfRequest(path, new URLSearchParams(query));

test('accepts every print route', () => {
  assert.deepEqual(parse('/libro/analisi-1/stampa/capitolo/numeri-reali', 'v=1.2.1'), {
    bookId: 'analisi-1',
    chapterId: 'numeri-reali',
    version: '1.2.1',
    printPath: '/reader/libro/analisi-1/stampa/capitolo/numeri-reali',
  });
  for (const route of ['libro', 'formulario', 'esercizi', 'esami']) {
    const parsed = parse(`/libro/fisica-1/stampa/${route}`, 'v=1.3.0');
    assert.equal(parsed.printPath, `/reader/libro/fisica-1/stampa/${route}`);
    assert.equal(parsed.chapterId, undefined);
  }
});

test('rejects malformed paths and ids', () => {
  for (const path of [
    '/libro/analisi-1/stampa',
    '/libro/analisi-1/stampa/laboratorio',
    '/libro/analisi-1/stampa/capitolo',
    '/libro/analisi-1/stampa/capitolo/a/b',
    '/libro/analisi-1/stampa/libro/',
    '/libro/Analisi-1/stampa/libro',
    '/libro/analisi_1/stampa/libro',
    '/libro/-analisi/stampa/libro',
    '/libro/analisi--1/stampa/libro',
    '/libro/%2e%2e/stampa/libro',
    '/libro/analisi-1/stampa/capitolo/numeri%20reali',
    `/libro/${'a'.repeat(101)}/stampa/libro`,
  ]) {
    assert.ok(parse(path, 'v=1').error, path);
  }
});

test('requires a well-formed version', () => {
  assert.ok(parse('/libro/analisi-1/stampa/libro').error);
  assert.ok(parse('/libro/analisi-1/stampa/libro', 'v=').error);
  assert.ok(parse('/libro/analisi-1/stampa/libro', 'v=1.0/2').error);
  assert.equal(parse('/libro/analisi-1/stampa/libro', 'v=1.0.0-beta.1%2Bb2').version, '1.0.0-beta.1+b2');
});

test('keeps only the options the route prints with, sorted', () => {
  const libro = parse('/libro/fisica-1/stampa/libro', 'v=1&soluzioni=0&capitoli=1,3&da=cinematica-del-punto&return=/x&utm=1&esercizi=5&esami=1');
  assert.equal(libro.printPath, '/reader/libro/fisica-1/stampa/libro?capitoli=1%2C3&esami=1&esercizi=5&soluzioni=0');

  const chapter = parse('/libro/fisica-1/stampa/capitolo/misure-e-vettori', 'v=1&capitoli=1&formulario=1&esercizi=tutti&math=katex');
  assert.equal(chapter.printPath, '/reader/libro/fisica-1/stampa/capitolo/misure-e-vettori?esercizi=tutti&math=katex');

  const exercises = parse('/libro/fisica-1/stampa/esercizi', 'v=1&difficolta=medio&capitolo=altri&esercizi=3');
  assert.equal(exercises.printPath, '/reader/libro/fisica-1/stampa/esercizi?capitolo=altri&difficolta=medio');

  const formulas = parse('/libro/fisica-1/stampa/formulario', 'v=1&capitolo=tutte&soluzioni=0');
  assert.equal(formulas.printPath, '/reader/libro/fisica-1/stampa/formulario?capitolo=tutte');
});

test('keeps an empty chapter list, which prints no chapter', () => {
  assert.equal(parse('/libro/fisica-1/stampa/libro', 'v=1&capitoli=').printPath, '/reader/libro/fisica-1/stampa/libro?capitoli=');
});

test('drops option values the page ignores, so they share the default document', () => {
  const plainBook = parse('/libro/fisica-1/stampa/libro', 'v=1').printPath;
  for (const junk of ['capitoli=<script>', 'soluzioni=0%0A', 'esercizi=7', 'formulario=forse', 'math=flat', 'math=zzz1', 'return=<script>']) {
    assert.equal(parse('/libro/fisica-1/stampa/libro', `v=1&${junk}`).printPath, plainBook, junk);
  }
  assert.equal(parse('/libro/fisica-1/stampa/esercizi', 'v=1&capitolo=x&difficolta=estrema').printPath, '/reader/libro/fisica-1/stampa/esercizi');
});

test('writes each option in one spelling', () => {
  assert.equal(parse('/libro/fisica-1/stampa/libro', 'v=1&capitoli=3,01,x,3').printPath, '/reader/libro/fisica-1/stampa/libro?capitoli=1%2C3');
  assert.equal(parse('/libro/fisica-1/stampa/esercizi', 'v=1&capitolo=007').printPath, '/reader/libro/fisica-1/stampa/esercizi?capitolo=7');
  // Any run of digits names a chapter, as on the page.
  assert.equal(parse('/libro/esempio/stampa/libro', 'v=1&capitoli=0001,2').printPath, '/reader/libro/esempio/stampa/libro?capitoli=1%2C2');
  assert.equal(parse('/libro/fisica-1/stampa/esercizi', 'v=1&capitolo=0001').printPath, '/reader/libro/fisica-1/stampa/esercizi?capitolo=1');
});

test('the cache key holds the deploy, the sorted query and the version', () => {
  const a = parse('/libro/fisica-1/stampa/libro', 'esami=1&v=1.3.0&capitoli=2');
  const b = parse('/libro/fisica-1/stampa/libro', 'capitoli=2&da=dinamica-del-punto&v=1.3.0&esami=1');
  const key = pdfCacheKey('https://politost.it', 'dep-1', a);
  assert.equal(key, 'https://politost.it/reader/pdf-cache/dep-1/libro/fisica-1/stampa/libro?capitoli=2&esami=1&v=1.3.0');
  assert.equal(pdfCacheKey('https://politost.it', 'dep-1', b), key);
  assert.notEqual(pdfCacheKey('https://politost.it', 'dep-2', a), key);
  const other = parse('/libro/fisica-1/stampa/libro', 'esami=1&v=1.3.1&capitoli=2');
  assert.notEqual(pdfCacheKey('https://politost.it', 'dep-1', other), key);
  assert.equal(
    pdfCacheKey('http://127.0.0.1:9088', 'dev', parse('/libro/esempio/stampa/capitolo/benvenuto', 'v=1')),
    'http://127.0.0.1:9088/reader/pdf-cache/dev/libro/esempio/stampa/capitolo/benvenuto?v=1',
  );
});

test('names the PDF after the page title', () => {
  assert.equal(
    contentDisposition("Fisica 1 · Capitolo 3. L'energia (parte *1*)"),
    "inline; filename*=UTF-8''Fisica%201%20%C2%B7%20Capitolo%203.%20L%27energia%20%28parte%20%2A1%2A%29.pdf",
  );
  assert.equal(contentDisposition('a/b\\c\nd'), "inline; filename*=UTF-8''a%20b%20c%20d.pdf");
  assert.equal(contentDisposition('   '), "inline; filename*=UTF-8''PoliTost%20Smartbook.pdf");
});

test('maps Browser Run refusals to 503 and other failures to 502', () => {
  for (const message of [
    'Unable to create new browser: code: 429: message: Browser time limit exceeded for today',
    'Unable to create new browser: code: 429: message: Too many requests',
    'Rate limit exceeded',
  ]) {
    assert.equal(renderFailureStatus(new Error(message)), 503, message);
  }
  for (const error of [
    new Error('Waiting for selector `html[data-print-ready="true"]` failed'),
    new Error('Unable to create new browser: code: 500: message: Internal error'),
    new Error('Timed out rendering the PDF'),
    'Protocol error',
  ]) {
    assert.equal(renderFailureStatus(error), 502, String(error));
  }
});
