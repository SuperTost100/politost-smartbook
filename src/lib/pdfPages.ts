/**
 * Page breaks for the PDF the print page makes on the device (src/print/phonePdf.ts). The sheet is
 * laid out as one long column at the printed width, and this picks where each A4 page starts and
 * ends, from plain box data in CSS px from the top of the column, the way a browser paginates.
 */

export interface Span {
  top: number;
  bottom: number;
}

export interface FlowBoxes {
  /**
   * What a break must not cut: each line of text, each image or formula, each border, and each
   * block that keeps its pieces together (`break-inside: avoid`) when it fits on a page. A block
   * taller than a page is given as its lines instead.
   */
  ink: Span[];
  /** Tops of the blocks that start a new page (`break-before: page`). */
  pageStarts: number[];
  /**
   * Positions where a break is taken only when no other fits: the bottom of a heading
   * (`break-after: avoid`), or a line that orphans or widows keep with the rest of its paragraph.
   */
  avoid: number[];
}

/** The part of the column one page shows, from `top` to `bottom`. */
export interface PageSlice {
  top: number;
  bottom: number;
}

/** Layout positions are fractional, and two measurements of one edge can differ by a little. */
const EPSILON = 0.5;

/** Ink spans sorted by top, with overlapping spans merged: a break can only fall between two of them. */
function mergeSpans(ink: Span[]): Span[] {
  const sorted = ink.filter((s) => s.bottom > s.top).sort((a, b) => a.top - b.top);
  const merged: Span[] = [];
  for (const span of sorted) {
    const last = merged[merged.length - 1];
    if (last && span.top < last.bottom - EPSILON) last.bottom = Math.max(last.bottom, span.bottom);
    else merged.push({ ...span });
  }
  return merged;
}

/**
 * The pages of a column of content `pageHeight` px tall each. A page ends in the last gap between
 * two ink spans that still fits, preferring gaps no `avoid` position falls in; whitespace at a
 * break is dropped, as print drops the margins around a page break. A block with `break-before:
 * page` starts a new page. When no gap fits, because one span is taller than a page, the page is
 * cut at its height.
 */
export function choosePageBreaks(boxes: FlowBoxes, pageHeight: number): PageSlice[] {
  const spans = mergeSpans(boxes.ink);
  if (spans.length === 0 || !(pageHeight > 0)) return [];
  const starts = [...boxes.pageStarts].sort((a, b) => a - b);
  const avoided = (start: number, end: number) => boxes.avoid.some((p) => p >= start - EPSILON && p <= end + EPSILON);
  const end = spans[spans.length - 1].bottom;
  // The first span that ends below a position: where a page starting there finds its first ink.
  const firstInkFrom = (y: number) => spans.find((s) => s.bottom > y + EPSILON);

  const pages: PageSlice[] = [];
  // The first page keeps the space above the first ink, as the printed page does.
  let top = Math.min(0, spans[0].top);
  while (top < end - EPSILON) {
    const limit = top + pageHeight;
    // A block that starts the page anyway, like a first chapter at the top of the column, makes no empty page.
    const firstInk = firstInkFrom(top);
    const contentTop = Math.max(top, firstInk?.top ?? top);
    const forced = starts.find((f) => f > contentTop + EPSILON);
    if (forced !== undefined && forced <= limit + EPSILON) {
      const next = firstInkFrom(forced);
      pages.push({ top, bottom: forced });
      if (!next) break;
      top = Math.max(forced, next.top);
      continue;
    }
    if (end <= limit + EPSILON) {
      pages.push({ top, bottom: end });
      break;
    }
    // Gaps whose content above fits on this page: the bottom of span i to the top of span i + 1.
    let best: { bottom: number; next: number } | null = null;
    let fallback: { bottom: number; next: number } | null = null;
    for (let i = 0; i < spans.length - 1; i++) {
      const gapStart = spans[i].bottom;
      const gapEnd = spans[i + 1].top;
      if (gapStart <= top + EPSILON) continue;
      if (gapStart > limit + EPSILON) break;
      const gap = { bottom: gapStart, next: gapEnd };
      fallback = gap;
      if (!avoided(gapStart, gapEnd)) best = gap;
    }
    const chosen = best ?? fallback;
    if (chosen) {
      pages.push({ top, bottom: chosen.bottom });
      top = chosen.next;
    } else {
      // One span is taller than the page: cut it at the page height.
      pages.push({ top, bottom: limit });
      top = limit;
    }
  }
  return pages;
}

/**
 * Line spans from the boxes of the text runs and inline boxes of one paragraph: boxes on one line
 * overlap, so they merge into that line.
 */
export function linesOf(boxes: Span[]): Span[] {
  return mergeSpans(boxes);
}

/**
 * The positions `orphans` and `widows` keep a break away from: after each of the first
 * `orphans - 1` lines and before each of the last `widows - 1`. Lines are given top to bottom.
 */
export function orphanAndWidowPositions(lines: Span[], orphans: number, widows: number): number[] {
  const positions: number[] = [];
  for (let i = 0; i < lines.length - 1; i++) {
    const before = i + 1;
    const after = lines.length - before;
    if (before < orphans || after < widows) positions.push(lines[i].bottom);
  }
  return positions;
}
