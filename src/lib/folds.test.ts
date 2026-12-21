import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { foldsOpenFrom, foldsState, hasFoldable, openFoldsAround } from './folds.ts';

test('the setting is open only when "open" was stored', () => {
  assert.equal(foldsOpenFrom('open'), true);
  for (const stored of [null, 'closed', '', 'true']) assert.equal(foldsOpenFrom(stored), false);
});

test('a section has something to fold when it has a proof or an example solution', () => {
  assert.equal(hasFoldable(['Testo.', ':::theorem\nT.\n:::\n\n:::proof\nP.\n:::']), true);
  assert.equal(hasFoldable([':::proof{title="per assurdo"}\nP.\n:::']), true);
  assert.equal(hasFoldable([':::example\nE.\n\n:::solution\nS.\n:::\n:::']), true);
  assert.equal(hasFoldable([':::example\nE.\n:::', ':::theorem\nT.\n:::', 'Una :::proof a metà riga.']), false);
});

const page = (html: string) => new JSDOM(`<!DOCTYPE html><body>${html}</body>`).window.document;
const fold = (open: boolean, inner = '') => `<details class="sb-box-fold"${open ? ' open' : ''}><summary>S</summary>${inner}</details>`;

test('the section folds read as none, all open, or some closed', () => {
  assert.equal(foldsState(page('<p>x</p>').body), 'none');
  assert.equal(foldsState(page(fold(true) + fold(true)).body), 'open');
  assert.equal(foldsState(page(fold(true) + fold(false)).body), 'closed');
});

test('a target inside a closed fold opens it, and a target outside opens nothing', () => {
  const doc = page(fold(false, '<div id="formula-1.2">f</div>') + fold(false, '<p id="fuori">x</p>'));
  const [first, second] = doc.querySelectorAll('details');
  openFoldsAround(doc.getElementById('formula-1.2')!);
  assert.equal(first.open, true);
  assert.equal(second.open, false);
  openFoldsAround(doc.body);
  assert.equal(second.open, false);
});
