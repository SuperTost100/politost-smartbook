import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { processImageBlocks } from '@politost/content-core';

type Props = {
  content: string;
  boxStyle?: 'tinted' | 'flat';
  variant?: 'screen' | 'print';
  formulaIndex?: Map<string, { id: string; chapter: number; number: number; label: string; latex: string }>;
};
let render: (props: Props, command?: { open: boolean; seq: number }) => Element;

before(async () => {
  const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
  // DOMPurify and antd need a document. tsx compiles the components' JSX to React.createElement,
  // because the root tsconfig has no `jsx` setting, so React must be a global here.
  Object.assign(globalThis, { window: dom.window, document: dom.window.document, React });
  const { ContentFlow } = await import('../components/ContentFlow.tsx');
  const { FoldCommandProvider } = await import('../context/FoldContext.tsx');
  render = (props, command) => {
    const host = dom.window.document.createElement('div');
    const flow = React.createElement(ContentFlow, props);
    host.innerHTML = renderToStaticMarkup(command ? React.createElement(FoldCommandProvider, { command }, flow) : flow);
    return host;
  };
});

const text = ':::theorem{id="1.2" title="di Weierstrass"}\nEnunciato.\n:::\n\n:::proof\nDimostrazione.\n:::';

test('chapter text draws a theorem in a tinted box with its id and a folded proof', () => {
  const box = render({ content: text, boxStyle: 'tinted' }).querySelector('.sb-box')!;
  assert.equal(box.getAttribute('role'), 'group');
  assert.equal(box.id, 'teorema-1.2');
  assert.ok(box.classList.contains('sb-box--tinted'));
  const label = [...box.querySelectorAll('[id]')].find((el) => el.id === box.getAttribute('aria-labelledby'));
  assert.equal(label?.textContent?.replace(/\s+/g, ' ').trim(), 'Teorema 1.2 · di Weierstrass');
  const proof = box.querySelector('details.sb-box-fold')!;
  assert.equal(proof.hasAttribute('open'), false);
  assert.equal(proof.querySelector('summary')?.textContent, 'DimostrazioneNascondiMostra');
});

test('text in a card, the default, draws the same box flat, without a tint or an id', () => {
  const box = render({ content: text }).querySelector('.sb-box')!;
  assert.ok(box.classList.contains('sb-box--flat'));
  assert.ok(box.classList.contains('sb-box--line'));
  assert.ok(!box.classList.contains('sb-box--tinted'));
  assert.equal(box.id, '');
  assert.equal(box.querySelector('.sb-box-fold-body')?.textContent, 'Dimostrazione.');
});

const solved = ':::example{id="1.1"}\nEnunciato.\n\n:::solution\nPrimo passo.\n\nSecondo passo.\n:::\n:::';

test('an example with a solution block shows its statement and folds the solution under "Svolgimento"', () => {
  const box = render({ content: solved, boxStyle: 'tinted' }).querySelector('.sb-box')!;
  assert.ok(box.classList.contains('has-fold'));
  assert.equal(box.querySelector('.sb-box-body')?.textContent, 'Enunciato.');
  const fold = box.querySelector('details.sb-box-fold[data-fold="solution"]')!;
  assert.equal(fold.hasAttribute('open'), false);
  assert.equal(fold.querySelector('.sb-box-word')?.textContent, 'Svolgimento');
  assert.equal(fold.querySelector('.sb-box-fold-body')?.textContent, 'Primo passo.Secondo passo.');
});

test('an example without the block is shown whole, as before', () => {
  const box = render({ content: ':::example\nEnunciato.\n\nPassi.\n:::', boxStyle: 'tinted' }).querySelector('.sb-box')!;
  assert.equal(box.querySelector('details'), null);
  assert.equal(box.querySelector('.sb-box-body')?.textContent, 'Enunciato.Passi.');
});

test('a proof on its own is a fold too', () => {
  const box = render({ content: ':::proof{title="per induzione"}\nPasso base.\n:::', boxStyle: 'tinted' }).querySelector('.sb-box')!;
  const fold = box.querySelector('details.sb-box-fold[data-fold="proof"]')!;
  assert.equal(fold.hasAttribute('open'), false);
  assert.match(fold.querySelector('summary')!.textContent!, /^Dimostrazione · per induzione/);
  // A formula inside it whose label repeats the proof's title shows no label, as in any box.
  const formula = { id: '1.1', chapter: 1, number: 1, label: 'Velocità limite', latex: 'v = g\\tau' };
  const named = (title: string) =>
    render({ content: `:::proof{title="${title}"}\nSi ha\n\n<!--FORMULA:1.1-->\n:::`, boxStyle: 'tinted', formulaIndex: new Map([['1.1', formula]]) });
  assert.equal(named('velocità limite').querySelector('.sb-formula-label'), null);
  assert.equal(named('per assurdo').querySelector('.sb-formula-label')?.textContent, 'Velocità limite');
});

test('folds start open when the section says so', () => {
  const host = render({ content: `${text}\n\n${solved}`, boxStyle: 'tinted' }, { open: true, seq: 0 });
  const folds = [...host.querySelectorAll('details.sb-box-fold')];
  assert.equal(folds.length, 2);
  assert.ok(folds.every((fold) => fold.hasAttribute('open')));
});

test('print shows every proof and solution open, under a plain label, with no control', () => {
  const host = render({ content: `${text}\n\n${solved}`, boxStyle: 'tinted', variant: 'print' });
  assert.equal(host.querySelectorAll('details, summary, button').length, 0);
  const solution = host.querySelector('.sb-box-fold[data-fold="solution"]')!;
  assert.equal(solution.querySelector('.sb-box-label')?.textContent, 'Svolgimento');
  assert.equal(solution.querySelector('.sb-box-fold-body')?.textContent, 'Primo passo.Secondo passo.');
  assert.equal(host.querySelector('.sb-box-fold[data-fold="proof"] .sb-box-fold-body')?.textContent, 'Dimostrazione.');
});

test('a caption and the name of a formula draw their formulas, on screen and in print', () => {
  const formula = { id: '1.1', chapter: 1, number: 1, label: 'Relazione tra $K_p$ e $K_c$', latex: '$$K_p = K_c$$' };
  // The chapter parser turns an image block into this marker.
  const content = processImageBlocks(':::image{src="assets/a.svg" alt="Una retta" caption="Fig. 1.1 — Da $\\bar{x}$ a <b>"}\n:::\n\n<!--FORMULA:1.1-->');
  for (const variant of ['screen', 'print'] as const) {
    const host = render({ content, variant, formulaIndex: new Map([['1.1', formula]]) });
    const caption = host.querySelector('figcaption')!;
    assert.equal(caption.querySelectorAll('.katex').length, 1, variant);
    assert.match(caption.textContent!, /Fig\. 1\.1.*Da .* a <b>$/s);
    const name = host.querySelector(variant === 'screen' ? '.sb-formula-label' : '.formula-header')!;
    assert.equal(name.querySelectorAll('.katex').length, 2, variant);
    assert.ok(!name.textContent!.includes('$'));
  }
  const screen = render({ content, formulaIndex: new Map([['1.1', formula]]) });
  // The scroll box takes its accessible name from here, so it holds no markup.
  assert.equal(screen.querySelector('.sb-formula-math')?.getAttribute('data-formula-label'), 'Relazione tra Kp e Kc');
});
