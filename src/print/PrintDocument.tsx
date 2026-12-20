import { Fragment, type MouseEvent, type ReactNode } from 'react';
import { inDocumentTarget } from '../lib/printLinks';
import { pinIntoView, READER_INPUT, scrollsThePage } from '../lib/scrollPin';
import markMono from '../../design-system/logo/ptsb-mark-mono.svg';
import './styles/document.css';

/** One block of the sheet. The sheet mounts its parts one at a time, so a whole book never blocks the page. */
export interface PrintPart {
  key: string;
  /** Names the part in the "preparing" status, e.g. "capitolo 3". */
  label: string;
  /** Starts on a new printed page. */
  newPage?: boolean;
  /**
   * The whole book only: a named page and the running head on its pages. A null head prints no
   * heads and no page number (the cover). A chapter and its exercises share one page name.
   */
  runningHead?: { page: string; head: string | null };
  /** On screen, lay it out only near the viewport (`content-visibility: auto`). */
  deferLayout?: boolean;
  node: ReactNode;
}

interface PrintDocumentProps {
  bookTitle: string;
  documentTitle: string;
  /** Licensed copies: repeated on every printed page (position: fixed repeats per page). */
  watermarkLabel?: string;
  /** The opener with the book and the document title; the whole book has a cover part instead. */
  opener?: boolean;
  parts: PrintPart[];
  /** Keys of the parts mounted so far (useProgressiveParts). */
  mounted: ReadonlySet<string>;
  /** Text of the "preparing" status, or null when the document is complete. */
  progress: string | null;
}

/** CSS string literal; the value only ever lands inside `content: "…"`. A form feed also ends a CSS string. */
function cssString(value: string): string {
  return `"${value.replace(/[\\"]/g, '\\$&').replace(/[\r\n\f]+/g, ' ')}"`;
}

/** A CSS identifier for a named page. */
function pageName(page: string): string {
  return `p-${page.replace(/[^a-zA-Z0-9-]/g, '-')}`;
}

/**
 * Running heads and page numbers go in @page margin boxes, built per document because margin boxes
 * cannot read text from the DOM. In the whole book each part with a running head gets a named page,
 * so each chapter's pages carry its own title. Browsers without margin-box support (Firefox today)
 * print the body without them.
 */
function pageRules(bookTitle: string, documentTitle: string, parts: PrintPart[]): string {
  let rules = `
@page {
  size: A4;
  margin: 20mm 18mm 22mm;
  @top-left { content: ${cssString(bookTitle)}; }
  @top-right { content: ${cssString(documentTitle)}; }
  @bottom-center { content: counter(page) " / " counter(pages); }
}
@page :first {
  @top-left { content: none; }
  @top-right { content: none; }
}`;
  const named = new Map<string, string | null>();
  for (const part of parts) {
    if (part.runningHead) named.set(pageName(part.runningHead.page), part.runningHead.head);
  }
  for (const [name, head] of named) {
    rules += head === null
      ? `\n@page ${name} { @top-left { content: none; } @top-right { content: none; } @bottom-center { content: none; } }`
      : `\n@page ${name} { @top-right { content: ${cssString(head)}; } }`;
  }
  return rules;
}

export function PrintBrand() {
  return (
    <div className="print-opener-brand">
      <img src={markMono} alt="" width={20} height={20} />
      <span>Smartbook</span>
    </div>
  );
}

/** How long a link waits for a part that is not on the page yet: the parts appear one after another. */
const TARGET_WAIT_MS = 15_000;
let waitingFor: ReturnType<typeof setInterval> | undefined;

/** Stops a link waiting for its target: a new click, or the reader scrolling elsewhere meanwhile. */
function stopWaiting() {
  clearInterval(waitingFor);
  waitingFor = undefined;
  for (const type of READER_INPUT) window.removeEventListener(type, onReaderInput, true);
}

function onReaderInput(event: Event) {
  if (scrollsThePage(event)) stopWaiting();
}

/**
 * On screen a link inside the document scrolls the preview to its target and holds it there while
 * the parts around it take their real height (content-visibility), until the reader scrolls
 * (pinIntoView). Left to the browser, it would add a history entry for the hash and scroll smoothly
 * through the whole book. A target whose part is not on the page yet is waited for, and the link
 * gives up quietly if it never comes or the reader scrolls meanwhile; either way the address does
 * not change.
 */
function followInDocumentLink(e: MouseEvent<HTMLElement>) {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const link = (e.target as Element).closest('a[href^="#"]');
  const href = link?.getAttribute('href');
  if (!link || !href || href.length < 2) return;
  e.preventDefault();
  const root = e.currentTarget;
  stopWaiting();
  const target = inDocumentTarget(root, href);
  if (target) {
    pinIntoView(target);
    return;
  }
  const started = performance.now();
  waitingFor = setInterval(() => {
    const found = root.isConnected ? inDocumentTarget(root, href) : null;
    if (found) pinIntoView(found);
    if (found || !root.isConnected || performance.now() - started > TARGET_WAIT_MS) stopWaiting();
  }, 100);
  for (const type of READER_INPUT) window.addEventListener(type, onReaderInput, { capture: true, passive: true });
}

/** One A4-width sheet: on screen it is the preview, in print it is the document. */
export function PrintDocument({ bookTitle, documentTitle, watermarkLabel, opener = true, parts, mounted, progress }: PrintDocumentProps) {
  return (
    <article className="print-sheet" data-theme="light" aria-label={`${bookTitle} · ${documentTitle}`} aria-busy={progress != null} onClick={followInDocumentLink}>
      <style>{pageRules(bookTitle, documentTitle, parts)}</style>
      {watermarkLabel && (
        <div className="print-watermark" aria-hidden>
          {Array.from({ length: 24 }, (_, i) => (
            <span key={i}>{watermarkLabel}</span>
          ))}
        </div>
      )}
      {opener && (
        <header className="print-opener">
          <PrintBrand />
          <p className="print-opener-book">{bookTitle}</p>
          <h1 className="print-opener-title">{documentTitle}</h1>
        </header>
      )}
      <div className="print-body">
        {parts.map((part) => {
          if (!mounted.has(part.key)) return null;
          const page = part.runningHead && pageName(part.runningHead.page);
          const className = [
            'print-part',
            part.newPage && 'print-part--page',
            part.deferLayout && 'print-part--deferred',
          ].filter(Boolean).join(' ');
          return (
            <Fragment key={part.key}>
              {part.newPage && (
                <div className="print-break no-print" aria-hidden>
                  <span>Nuova pagina</span>
                </div>
              )}
              {/* The running head again for the PDF made on the device (phonePdf.ts), which cannot read @page rules. */}
              <div
                className={className}
                style={page ? { page } : undefined}
                data-running-head={part.runningHead ? (part.runningHead.head ?? '') : undefined}
              >
                {part.node}
              </div>
            </Fragment>
          );
        })}
        {progress && (
          <p className="print-progress no-print" role="status">
            {progress}
          </p>
        )}
      </div>
    </article>
  );
}
