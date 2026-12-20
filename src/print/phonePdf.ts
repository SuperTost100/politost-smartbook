/**
 * The PDF the print page makes on the device, for a browser whose `window.print()` does nothing
 * (docs/Print.md, "Browser support"). The sheet is copied into a hidden frame that lays it out with
 * the print rules at the printed width, the column is cut into A4 pages between lines and around
 * blocks that keep together (src/lib/pdfPages.ts), and each page is drawn as an image with
 * modern-screenshot and placed in the PDF with jsPDF, with the running head, the page number and the
 * web links the printed page has. This module loads only when it is needed, with both libraries.
 */
import { jsPDF } from 'jspdf';
import { createContext, destroyContext, domToCanvas, type Context, type Options } from 'modern-screenshot';
import { choosePageBreaks, linesOf, orphanAndWidowPositions, type FlowBoxes, type PageSlice, type Span } from '../lib/pdfPages';
import { waitForImages } from './waitForImages';

/** The printed page of `pageRules` in PrintDocument.tsx: A4 with these margins, in mm. */
const PAGE = { width: 210, height: 297, top: 20, side: 18, bottom: 22 };
const COLUMN_MM = PAGE.width - 2 * PAGE.side;
const PAGE_BODY_MM = PAGE.height - PAGE.top - PAGE.bottom;
/** 192 dpi: a full page is about 1315 × 1928 px, 2.5 megapixels, far below iOS's 16.7 per canvas. */
const SCALE = 2;
const JPEG_QUALITY = 0.85;
/** The colour of the margin boxes in document.css. */
const HEAD_RGB: [number, number, number] = [0x50, 0x57, 0x6a];
const FOLIO_RGB: [number, number, number] = [0x5f, 0x66, 0x75];
const EPSILON = 0.5;

export interface PhonePdfOptions {
  /** The PDF's title, which the share sheet shows. */
  title: string;
  /** The margin boxes of every page but the first: the book on the left, the document on the right. */
  runningHead: { left: string; right: string };
  onProgress?: (done: number, total: number) => void;
  signal?: AbortSignal;
}

/** A block of the column: where it is, and the height that keeps its frame when a page cuts it. */
interface Block extends Span {
  /** CSS height that gives the block its laid-out height, for blocks a page may cut. */
  height?: number;
}

interface Column extends FlowBoxes {
  /** The blocks a page may leave out when they are wholly on other pages. */
  blocks: Map<Element, Block>;
  /** What print repeats on every page (`position: fixed`), such as the watermark. */
  fixed: Element[];
  /** The whole book's parts with their own running head: null prints none, and no page number. */
  heads: { span: Span; head: string | null }[];
  /** The widest each image is drawn, in CSS px, to rasterize it sharp enough. */
  imageWidths: Map<string, number>;
}

/* ── The frame ────────────────────────────────────────────────────── */

/**
 * How a media query reads in print: print rules apply, screen rules drop, and queries on the
 * viewport alone stay for the frame to evaluate, since its viewport is the printed column.
 */
function printMedia(mediaText: string): 'all' | 'keep' | 'drop' {
  const text = mediaText.trim().toLowerCase();
  if (!text || text === 'all') return 'all';
  let keep = false;
  for (const query of text.split(',').map((q) => q.trim())) {
    const negated = query.match(/^not\s+(\w+)/);
    if (negated) {
      if (negated[1] !== 'print' && negated[1] !== 'all') return 'all';
      continue;
    }
    if (/\bprint\b/.test(query)) return 'all';
    if (/\b(screen|speech)\b/.test(query)) continue;
    keep = true;
  }
  return keep ? 'keep' : 'drop';
}

const CSS_URL = /url\(\s*(['"]?)([^'")]+)\1\s*\)/g;

/** A rule's text moves into a <style> of the frame, so its relative URLs are made absolute. */
function absoluteUrls(css: string, base: string): string {
  return css.replace(CSS_URL, (whole, _quote: string, url: string) =>
    /^(?:[a-z][a-z0-9+.-]*:|#)/i.test(url) ? whole : `url("${new URL(url, base).href}")`,
  );
}

function readRules(sheet: CSSStyleSheet): CSSRuleList | null {
  try {
    return sheet.cssRules;
  } catch {
    // A stylesheet of another origin cannot be read; the app has none.
    return null;
  }
}

/**
 * A font face with one source, its woff2 file. modern-screenshot embeds every source a face lists,
 * and its own filter for one format drops the sources of some faces when it runs on several.
 */
function woff2Face(rule: CSSFontFaceRule, base: string): string {
  const sources = [...rule.style.getPropertyValue('src').matchAll(/url\(\s*(['"]?)([^'")]+)\1\s*\)\s*(?:format\(\s*(['"]?)([^'")]+)\3\s*\))?/g)];
  const chosen = sources.find((m) => /^woff2/.test(m[4] ?? '')) ?? sources[0];
  if (!chosen) return `${rule.cssText}\n`;
  const descriptors = [...rule.style]
    .filter((name) => name !== 'src')
    .map((name) => `${name}:${rule.style.getPropertyValue(name)};`)
    .join('');
  return `@font-face{${descriptors}src:url("${new URL(chosen[2], base).href}");}\n`;
}

/** The rules as print reads them, one media rule at a time; @page rules are drawn by jsPDF instead. */
function printRules(rules: CSSRuleList, base: string): string {
  let css = '';
  for (const rule of Array.from(rules)) {
    if (rule instanceof CSSImportRule) {
      const choice = printMedia(rule.media.mediaText);
      const inner = rule.styleSheet && readRules(rule.styleSheet);
      if (choice === 'drop' || !inner) continue;
      const text = printRules(inner, rule.styleSheet?.href ?? base);
      css += choice === 'keep' ? `@media ${rule.media.mediaText}{${text}}\n` : text;
    } else if (rule instanceof CSSMediaRule) {
      const choice = printMedia(rule.media.mediaText);
      if (choice === 'drop') continue;
      const text = printRules(rule.cssRules, base);
      css += choice === 'keep' ? `@media ${rule.media.mediaText}{${text}}\n` : text;
    } else if (rule instanceof CSSSupportsRule) {
      css += `@supports ${rule.conditionText}{${printRules(rule.cssRules, base)}}\n`;
    } else if (typeof CSSLayerBlockRule !== 'undefined' && rule instanceof CSSLayerBlockRule) {
      css += `@layer${rule.name ? ` ${rule.name}` : ''}{${printRules(rule.cssRules, base)}}\n`;
    } else if (rule instanceof CSSFontFaceRule) {
      css += woff2Face(rule, base);
    } else if (!(rule instanceof CSSPageRule)) {
      css += `${absoluteUrls(rule.cssText, base)}\n`;
    }
  }
  return css;
}

/** The page's stylesheets with print media turned on. */
function printStyles(): string {
  let css = '';
  for (const sheet of Array.from(document.styleSheets)) {
    const rules = readRules(sheet);
    if (!rules || sheet.disabled) continue;
    const choice = printMedia(sheet.media.mediaText);
    if (choice === 'drop') continue;
    const text = printRules(rules, sheet.href ?? document.baseURI);
    css += choice === 'keep' ? `@media ${sheet.media.mediaText}{${text}}\n` : text;
  }
  return css;
}

/** A hidden frame whose viewport is the printed column, so width media queries read as in print. */
async function openFrame(): Promise<HTMLIFrameElement> {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  frame.style.cssText = `position:fixed;top:0;left:-10000px;width:${COLUMN_MM}mm;height:${PAGE_BODY_MM}mm;border:0;opacity:0;pointer-events:none;`;
  const loaded = new Promise<void>((resolve) => frame.addEventListener('load', () => resolve(), { once: true }));
  // A document of its own in standards mode: the initial about:blank lays out in quirks mode.
  frame.srcdoc = '<!DOCTYPE html><html><head><meta charset="utf-8"></head><body></body></html>';
  document.body.append(frame);
  await loaded;
  const doc = frame.contentDocument;
  if (!doc) throw new Error('The layout frame has no document.');
  for (const name of ['lang', 'data-theme', 'class']) {
    const value = document.documentElement.getAttribute(name);
    if (value) doc.documentElement.setAttribute(name, value);
  }
  const style = doc.createElement('style');
  style.textContent = `${printStyles()}\nbody{margin:0}`;
  doc.head.append(style);
  return frame;
}

/** The numbers of an ordered list stay right on a page that leaves out its first items. */
function numberListItems(root: Element): void {
  for (const list of root.querySelectorAll('ol')) {
    // Elements of the frame are not instances of this window's classes.
    const items = [...list.children].filter((child) => child.tagName === 'LI');
    let n = list.hasAttribute('start') ? list.start : list.reversed ? items.length : 1;
    for (const item of items) {
      if (item.hasAttribute('value')) n = Number(item.getAttribute('value'));
      item.setAttribute('value', String(n));
      n += list.reversed ? -1 : 1;
    }
  }
}

/* ── Measuring the column ─────────────────────────────────────────── */

const PRUNABLE = new Set(['block', 'list-item', 'flow-root', 'flex', 'grid', 'table']);
const FIXED_HEIGHT = new Set(['block', 'list-item', 'flow-root']);
const ATOMIC_TAGS = new Set(['IMG', 'svg', 'CANVAS', 'VIDEO', 'IFRAME', 'OBJECT', 'EMBED', 'INPUT', 'math']);

const px = (value: string) => Number.parseFloat(value) || 0;
const avoids = (...values: (string | undefined)[]) => values.some((v) => v === 'avoid' || v === 'avoid-page');
const forcesPage = (breakBefore: string, pageBreakBefore: string | undefined) =>
  ['page', 'always', 'left', 'right', 'recto', 'verso'].includes(breakBefore) || pageBreakBefore === 'always';

/**
 * Everything the page breaks need, read from the laid-out column in CSS px from its top: the ink a
 * break must not cut, the forced and the avoided breaks, and the blocks a page may leave out.
 */
function measureColumn(column: HTMLElement, pageHeight: number): Column {
  const win = column.ownerDocument.defaultView!;
  const origin = column.getBoundingClientRect().top;
  const range = column.ownerDocument.createRange();
  const out: Column = { ink: [], pageStarts: [], avoid: [], blocks: new Map(), fixed: [], heads: [], imageWidths: new Map() };
  const spanOf = (r: DOMRect): Span => ({ top: r.top - origin, bottom: r.bottom - origin });

  /** Returns whether `el` is a block a page may leave out. */
  const visit = (el: Element, inBlock: boolean): boolean => {
    const cs = win.getComputedStyle(el);
    if (cs.display === 'none') return false;
    if (cs.position === 'fixed') {
      out.fixed.push(el);
      return false;
    }
    if (cs.display === 'contents') {
      for (const child of el.childNodes) visitNode(child, inBlock);
      return false;
    }
    const box = spanOf(el.getBoundingClientRect());
    if (el.tagName === 'IMG') {
      const src = (el as HTMLImageElement).currentSrc || (el as HTMLImageElement).src;
      out.imageWidths.set(src, Math.max(out.imageWidths.get(src) ?? 0, el.getBoundingClientRect().width));
    }
    // Images, formulas and inline blocks are cut by nothing: one piece of ink each.
    if (ATOMIC_TAGS.has(el.tagName) || cs.display.startsWith('inline-') || cs.position === 'absolute') {
      if (box.bottom > box.top && cs.visibility !== 'hidden') out.ink.push(box);
      return false;
    }
    const prunable = inBlock && PRUNABLE.has(cs.display) && cs.cssFloat === 'none' && cs.position !== 'absolute';
    if (prunable) {
      const block: Block = { ...box };
      if (FIXED_HEIGHT.has(cs.display)) {
        const frame = px(cs.paddingTop) + px(cs.paddingBottom) + px(cs.borderTopWidth) + px(cs.borderBottomWidth);
        block.height = (box.bottom - box.top) - (cs.boxSizing === 'border-box' ? 0 : frame);
      }
      out.blocks.set(el, block);
      if (forcesPage(cs.breakBefore, cs.pageBreakBefore)) out.pageStarts.push(box.top);
      if (avoids(cs.breakAfter, cs.pageBreakAfter)) out.avoid.push(box.bottom);
      const head = el.getAttribute('data-running-head');
      if (head !== null) out.heads.push({ span: box, head: head || null });
    }
    // A frame's top or bottom border stays with the content inside it.
    const top = px(cs.borderTopWidth);
    if (top > 0 && cs.borderTopStyle !== 'none' && cs.borderTopStyle !== 'hidden') {
      out.ink.push({ top: box.top, bottom: box.top + top });
      out.avoid.push(box.top + top);
    }
    const bottom = px(cs.borderBottomWidth);
    if (bottom > 0 && cs.borderBottomStyle !== 'none' && cs.borderBottomStyle !== 'hidden') {
      out.ink.push({ top: box.bottom - bottom, bottom: box.bottom });
      out.avoid.push(box.bottom - bottom);
    }
    // A block that keeps together and fits is one piece of ink; a taller one breaks between its lines.
    if (avoids(cs.breakInside, cs.pageBreakInside) && box.bottom - box.top <= pageHeight) {
      out.ink.push(box);
      return prunable;
    }
    const firstInk = out.ink.length;
    let blockChild = false;
    for (const child of el.childNodes) {
      if (visitNode(child, prunable)) blockChild = true;
    }
    // A paragraph: orphans and widows keep its first and last lines together.
    if (prunable && !blockChild) {
      const lines = linesOf(out.ink.slice(firstInk));
      const orphans = Number.parseInt(cs.orphans, 10) || 2;
      const widows = Number.parseInt(cs.widows, 10) || 2;
      out.avoid.push(...orphanAndWidowPositions(lines, orphans, widows));
    }
    return prunable;
  };

  const visitNode = (node: Node, inBlock: boolean): boolean => {
    if (node.nodeType === Node.TEXT_NODE) {
      if (!/\S/.test((node as Text).data)) return false;
      range.selectNodeContents(node);
      for (const rect of range.getClientRects()) {
        if (rect.height > 0) out.ink.push(spanOf(rect));
      }
      return false;
    }
    return node.nodeType === Node.ELEMENT_NODE ? visit(node as Element, inBlock) : false;
  };

  visit(column, true);
  return out;
}

/* ── One page ─────────────────────────────────────────────────────── */

/**
 * A copy of the column with only the blocks that reach into `page`. Blocks wholly on the page are
 * copied whole, and the ones the page cuts keep their height, so a frame cut at the bottom of the
 * page still runs past it. `leaf` is the first block copied, to line the copy up with the column.
 */
function copyForPage(column: Column, page: PageSlice, root: Element) {
  let leaf: { from: Element; to: Element } | null = null;
  const fixed = new Set(column.fixed);
  const copy = (el: Element): Element | null => {
    if (fixed.has(el)) return null;
    const block = column.blocks.get(el);
    if (!block) return el.cloneNode(true) as Element;
    if (block.bottom <= page.top + EPSILON || block.top >= page.bottom - EPSILON) return null;
    if (block.top >= page.top - EPSILON && block.bottom <= page.bottom + EPSILON) {
      const whole = el.cloneNode(true) as Element;
      leaf ??= { from: el, to: whole };
      return whole;
    }
    const shallow = el.cloneNode(false) as Element;
    let blockChild = false;
    for (const child of el.childNodes) {
      if (child.nodeType !== Node.ELEMENT_NODE) {
        shallow.append(child.cloneNode(true));
        continue;
      }
      const kept = copy(child as Element);
      if (!kept) continue;
      shallow.append(kept);
      if (column.blocks.has(child as Element)) blockChild = true;
    }
    if (!blockChild) leaf ??= { from: el, to: shallow };
    if (block.bottom > page.bottom + EPSILON && block.height !== undefined && 'style' in shallow) {
      (shallow as HTMLElement).style.height = `${block.height}px`;
    }
    return shallow;
  };
  const sheet = copy(root);
  return { sheet, leaf: leaf as { from: Element; to: Element } | null };
}

interface PageLink {
  x: number;
  y: number;
  w: number;
  h: number;
  url: string;
}

/** Marks the blocks whose height comes from their content (see `autoHeights`). */
const AUTO_HEIGHT = 'data-pdf-auto-height';

/**
 * modern-screenshot writes each element's computed height into the copy it draws, and a block with
 * a fixed height no longer lets its last child's bottom margin collapse through it: the text after
 * every display formula moved up 6 px. Blocks in the flow that take their height from their content
 * are marked, and their copies get `height: auto` back.
 */
function markAutoHeights(root: Element): void {
  const win = root.ownerDocument.defaultView!;
  for (const el of root.querySelectorAll('*')) {
    if (ATOMIC_TAGS.has(el.tagName) || (el as HTMLElement).style?.height) continue;
    const cs = win.getComputedStyle(el);
    if (FIXED_HEIGHT.has(cs.display) && (cs.position === 'static' || cs.position === 'relative')) el.setAttribute(AUTO_HEIGHT, '');
  }
}

function autoHeights(clone: Node): void {
  if (clone.nodeType === Node.ELEMENT_NODE && (clone as Element).hasAttribute(AUTO_HEIGHT)) (clone as HTMLElement).style.height = 'auto';
}

/** The page as the printed page shows it: the copy, moved up to the page's top and clipped at its bottom. */
async function buildPage(doc: Document, column: Column, page: PageSlice, sheet: Element, width: number) {
  const height = page.bottom - page.top;
  const root = doc.createElement('div');
  root.style.cssText = `position:relative;overflow:hidden;width:${width}px;height:${height}px;background:#fff;`;
  const shifter = doc.createElement('div');
  shifter.style.display = 'flow-root';
  const { sheet: copy, leaf } = copyForPage(column, page, sheet);
  if (copy) shifter.append(copy);
  root.append(shifter);
  // What print repeats on every page covers each page.
  for (const el of column.fixed) {
    const repeated = el.cloneNode(true) as HTMLElement;
    repeated.style.position = 'absolute';
    repeated.style.inset = '0';
    root.append(repeated);
  }
  doc.body.append(root);
  // A figure not loaded yet has no height, and everything below it would sit too high.
  await waitForImages(root);
  if (leaf) {
    const want = column.blocks.get(leaf.from)!.top - page.top;
    const got = leaf.to.getBoundingClientRect().top - shifter.getBoundingClientRect().top;
    shifter.style.marginTop = `${want - got}px`;
  }
  const links: PageLink[] = [];
  const box = root.getBoundingClientRect();
  for (const a of root.querySelectorAll('a[href]')) {
    const url = (a as HTMLAnchorElement).href;
    if (!/^https?:/i.test(url)) continue;
    for (const r of a.getClientRects()) {
      const top = Math.max(r.top, box.top);
      const bottom = Math.min(r.bottom, box.bottom);
      if (bottom - top < 1 || r.width < 1) continue;
      links.push({ x: r.left - box.left, y: top - box.top, w: r.width, h: bottom - top, url });
    }
  }
  markAutoHeights(root);
  return { root, height, links };
}

/* ── Images, text and the PDF ─────────────────────────────────────── */

/**
 * modern-screenshot fetches each image to embed it, and the CSP (connect-src) blocks fetching the
 * blob: URLs of imported books. An image the page already shows draws on a canvas instead.
 */
function rasterizer(widths: Map<string, number>, doc: Document) {
  return async (url: string): Promise<string | false> => {
    if (!url.startsWith('blob:')) return false;
    try {
      const img = doc.createElement('img');
      img.src = url;
      await img.decode();
      const target = Math.max(img.naturalWidth, (widths.get(url) ?? 0) * SCALE);
      const ratio = Math.min(target / (img.naturalWidth || 1), 4096 / (img.naturalWidth || 1), 4096 / (img.naturalHeight || 1));
      const canvas = doc.createElement('canvas');
      canvas.width = Math.max(1, Math.round((img.naturalWidth || 300) * ratio));
      canvas.height = Math.max(1, Math.round((img.naturalHeight || 150) * ratio));
      canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL('image/png');
      canvas.width = canvas.height = 0;
      return data;
    } catch {
      return false;
    }
  };
}

/** jsPDF's standard fonts write Windows-1252: other characters lose their accents, or become "?". */
const WIN_ANSI_EXTRA = new Set('€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ');
function winAnsi(text: string): string {
  return [...text]
    .map((c) => {
      if (c.charCodeAt(0) < 0x100 || WIN_ANSI_EXTRA.has(c)) return c;
      const base = c.normalize('NFKD').replace(/[̀-ͯ]/g, '');
      return [...base].every((b) => b.charCodeAt(0) < 0x100) ? base : '?';
    })
    .join('');
}

/** `text` cut with an ellipsis to `maxWidth` mm in the current font. */
function fit(pdf: jsPDF, text: string, maxWidth: number): string {
  if (pdf.getTextWidth(text) <= maxWidth) return text;
  let cut = text;
  while (cut.length > 1 && pdf.getTextWidth(`${cut}…`) > maxWidth) cut = cut.slice(0, -1);
  return `${cut.trimEnd()}…`;
}

/** The @page margin boxes of document.css, in jsPDF's standard fonts. */
function drawMargins(pdf: jsPDF, left: string | null, right: string | null, folio: string | null): void {
  const half = COLUMN_MM / 2 - 4;
  if (left) {
    pdf.setFont('courier', 'normal');
    pdf.setFontSize(7.5);
    pdf.setTextColor(...HEAD_RGB);
    pdf.text(fit(pdf, winAnsi(left.toLocaleUpperCase('it')), half), PAGE.side, PAGE.top - 3.5, { charSpace: 0.16 });
  }
  if (right) {
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    pdf.setTextColor(...HEAD_RGB);
    pdf.text(fit(pdf, winAnsi(right), half), PAGE.width - PAGE.side, PAGE.top - 3.5, { align: 'right' });
  }
  if (folio) {
    pdf.setFont('courier', 'normal');
    pdf.setFontSize(7.5);
    pdf.setTextColor(...FOLIO_RGB);
    pdf.text(folio, PAGE.width / 2, PAGE.height - PAGE.bottom + 5.6, { align: 'center' });
  }
}

const yieldToBrowser = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

async function jpegBytes(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY));
  // Safari frees a canvas's memory only when it has no size left.
  canvas.width = canvas.height = 0;
  if (!blob) throw new Error('The page could not be encoded.');
  return new Uint8Array(await blob.arrayBuffer());
}

/**
 * The PDF of `sheet`, which the caller has prepared as for printing (images, fonts and flat
 * formulas, `preparePrint` in PrintPage.tsx). Works offline and for imported books.
 */
export async function makePhonePdf(sheet: HTMLElement, options: PhonePdfOptions): Promise<Blob> {
  const { signal, onProgress } = options;
  const frame = await openFrame();
  let context: Context<HTMLElement> | null = null;
  try {
    signal?.throwIfAborted();
    const doc = frame.contentDocument!;
    const column = doc.createElement('div');
    column.style.cssText = `display:flow-root;width:${COLUMN_MM}mm;`;
    const copy = doc.importNode(sheet, true);
    copy.removeAttribute('aria-busy');
    for (const style of copy.querySelectorAll('style')) style.remove();
    for (const img of copy.querySelectorAll('img')) img.loading = 'eager';
    numberListItems(copy);
    column.append(copy);
    doc.body.append(column);
    column.getBoundingClientRect();
    await Promise.all([waitForImages(copy), doc.fonts?.ready]);
    // A font a later rule asks for starts loading only once the layout above uses it.
    await doc.fonts?.ready;
    signal?.throwIfAborted();

    const width = column.getBoundingClientRect().width;
    const pxPerMm = width / COLUMN_MM;
    const pageHeight = PAGE_BODY_MM * pxPerMm;
    const measured = measureColumn(column, pageHeight);
    const pages = choosePageBreaks(measured, pageHeight);
    if (pages.length === 0) throw new Error('The sheet has nothing to print.');
    onProgress?.(0, pages.length);
    // Pages copy from the column without laying it out again.
    column.style.display = 'none';

    const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });
    pdf.setProperties({ title: options.title });
    const shotOptions: Options = {
      scale: SCALE,
      backgroundColor: '#ffffff',
      fetchFn: rasterizer(measured.imageWidths, doc),
      onCloneEachNode: autoHeights,
    };
    for (const [index, page] of pages.entries()) {
      signal?.throwIfAborted();
      const built = await buildPage(doc, measured, page, copy, width);
      if (!context) {
        context = await createContext(built.root, shotOptions);
      } else {
        context.node = built.root;
        context.width = width;
        context.height = built.height;
      }
      const bytes = await jpegBytes(await domToCanvas(context));
      built.root.remove();

      if (index > 0) pdf.addPage('a4', 'portrait');
      pdf.addImage(bytes, 'JPEG', PAGE.side, PAGE.top, COLUMN_MM, built.height / pxPerMm, undefined, 'FAST');
      for (const link of built.links) {
        pdf.link(PAGE.side + link.x / pxPerMm, PAGE.top + link.y / pxPerMm, link.w / pxPerMm, link.h / pxPerMm, { url: link.url });
      }
      // The head of the part the page starts in, as Chromium's named pages; a null head prints none.
      const part = measured.heads.find((h) => h.span.top <= page.top + EPSILON && page.top < h.span.bottom - EPSILON)
        ?? measured.heads.find((h) => h.span.top >= page.top - EPSILON);
      const bare = part !== undefined && part.head === null;
      const first = index === 0;
      drawMargins(
        pdf,
        first || bare ? null : options.runningHead.left,
        first || bare ? null : (part?.head ?? options.runningHead.right),
        bare ? null : `${index + 1} / ${pages.length}`,
      );
      onProgress?.(index + 1, pages.length);
      await yieldToBrowser();
    }
    // Cancelled while the last page was drawn: the PDF is of a document no longer on screen.
    signal?.throwIfAborted();
    return pdf.output('blob');
  } finally {
    if (context) destroyContext(context);
    frame.remove();
  }
}
