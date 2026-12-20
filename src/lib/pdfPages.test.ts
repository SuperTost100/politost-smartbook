import { test } from 'node:test';
import assert from 'node:assert/strict';
import { choosePageBreaks, linesOf, orphanAndWidowPositions, type Span } from './pdfPages.ts';

/** `count` lines of text 20 px apart, each 16 px tall, from `top`. */
function lines(top: number, count: number): Span[] {
  return Array.from({ length: count }, (_, i) => ({ top: top + i * 20, bottom: top + i * 20 + 16 }));
}

test('a short column is one page', () => {
  assert.deepEqual(choosePageBreaks({ ink: lines(0, 3), pageStarts: [], avoid: [] }, 100), [{ top: 0, bottom: 56 }]);
});

test('text breaks between two lines, never through one, and the next page starts at the next line', () => {
  const pages = choosePageBreaks({ ink: lines(0, 12), pageStarts: [], avoid: [] }, 100);
  // Lines end at 16, 36, 56, 76, 96: the fifth is the last that fits in 100 px.
  assert.deepEqual(pages[0], { top: 0, bottom: 96 });
  assert.equal(pages[1].top, 100);
  for (const page of pages) assert.ok(page.bottom - page.top <= 100);
  assert.equal(pages[pages.length - 1].bottom, 236);
});

test('a block kept in one piece moves whole to the next page when it does not fit', () => {
  const ink = [...lines(0, 3), { top: 70, bottom: 150 }];
  assert.deepEqual(choosePageBreaks({ ink, pageStarts: [], avoid: [] }, 100), [
    { top: 0, bottom: 56 },
    { top: 70, bottom: 150 },
  ]);
});

test('break-before: page starts a new page even when the page has room', () => {
  const ink = [...lines(0, 2), ...lines(100, 2)];
  assert.deepEqual(choosePageBreaks({ ink, pageStarts: [90], avoid: [] }, 1000), [
    { top: 0, bottom: 90 },
    { top: 100, bottom: 136 },
  ]);
});

test('a page break at the first ink of the column makes no empty page', () => {
  const pages = choosePageBreaks({ ink: lines(10, 2), pageStarts: [10], avoid: [] }, 1000);
  assert.deepEqual(pages, [{ top: 0, bottom: 46 }]);
});

test('a break after a heading is taken only when nothing else fits', () => {
  // A heading on the line from 80 to 96: the gap after it is avoided, so the page ends before it.
  const ink = lines(0, 6);
  assert.deepEqual(choosePageBreaks({ ink, pageStarts: [], avoid: [96] }, 100)[0], { top: 0, bottom: 76 });
  // When every gap is avoided, the last one that fits is still taken.
  assert.deepEqual(choosePageBreaks({ ink, pageStarts: [], avoid: [16, 36, 56, 76, 96] }, 100)[0], { top: 0, bottom: 96 });
});

test('something taller than a page with no line in it is cut at the page height', () => {
  const pages = choosePageBreaks({ ink: [{ top: 0, bottom: 250 }], pageStarts: [], avoid: [] }, 100);
  assert.deepEqual(pages, [
    { top: 0, bottom: 100 },
    { top: 100, bottom: 200 },
    { top: 200, bottom: 250 },
  ]);
});

test('boxes on one line merge into that line, and overlapping ink is never cut', () => {
  assert.deepEqual(linesOf([{ top: 0, bottom: 16 }, { top: 2, bottom: 18 }, { top: 20, bottom: 36 }]), [
    { top: 0, bottom: 18 },
    { top: 20, bottom: 36 },
  ]);
  // A tall inline formula on the third line reaches into the fourth: no break between them.
  const ink = [...lines(0, 6), { top: 40, bottom: 66 }];
  assert.deepEqual(choosePageBreaks({ ink, pageStarts: [], avoid: [] }, 75)[0], { top: 0, bottom: 36 });
});

test('orphans and widows keep the first and last lines of a paragraph together', () => {
  const para = lines(0, 6);
  // orphans 3: no break after line 1 or 2; widows 3: none before the last two lines.
  assert.deepEqual(orphanAndWidowPositions(para, 3, 3), [16, 36, 76, 96]);
  assert.deepEqual(orphanAndWidowPositions(para, 1, 1), []);
  assert.deepEqual(orphanAndWidowPositions(lines(0, 3), 2, 2), [16, 36]);
});
