/**
 * When the browser cannot print. Some in-app browsers on iOS and Android (Arc Search, for one) have a
 * `window.print()` that does nothing: no dialog, no `beforeprint`. There the print button makes a
 * PDF and opens the share sheet, whose Print action prints it (docs/Print.md, "Browser support").
 * These are the parts of that flow that need no DOM: the dialog check, the remembered browser, the
 * address of the server's PDF and the check of its bytes.
 */
import { readStored, removeStored, writeStored } from './webStorage';

/** This browser opened no print dialog when asked to print: its print button goes straight to the PDF. */
const STORAGE_KEY = 'politost-print-pdf';

/** Where storage is blocked, the browser is remembered until the page closes. */
let rememberedHere = false;

export function printsToPdf(): boolean {
  return rememberedHere || readStored(STORAGE_KEY) === '1';
}

export function rememberPrintsToPdf(): void {
  rememberedHere = true;
  writeStored(STORAGE_KEY, '1');
}

export function forgetPrintsToPdf(): void {
  rememberedHere = false;
  removeStored(STORAGE_KEY);
}

/**
 * How long a print dialog may take to show itself after `window.print()`. Chromium and Firefox fire
 * `beforeprint` inside the call, so there the answer comes at once; iOS Safari's timing is not
 * measured yet, so the wait errs long.
 */
export const PRINT_DIALOG_WAIT_MS = 1500;

/** What tells that a print dialog opened, and the clock the wait runs on. Tests pass their own. */
export interface PrintDialogSignals {
  /** Calls `onOpen` when the browser starts printing. Returns what stops listening. */
  listen(onOpen: () => void): () => void;
  /** Calls `done` after `ms`. Returns what cancels it. */
  wait(ms: number, done: () => void): () => void;
}

export function browserPrintSignals(win: Window = window): PrintDialogSignals {
  return {
    listen(onOpen) {
      const media = win.matchMedia?.('print');
      const onMedia = (event: MediaQueryListEvent) => {
        if (event.matches) onOpen();
      };
      win.addEventListener('beforeprint', onOpen);
      win.addEventListener('afterprint', onOpen);
      media?.addEventListener?.('change', onMedia);
      return () => {
        win.removeEventListener('beforeprint', onOpen);
        win.removeEventListener('afterprint', onOpen);
        media?.removeEventListener?.('change', onMedia);
      };
    },
    wait(ms, done) {
      const timer = win.setTimeout(done, ms);
      return () => win.clearTimeout(timer);
    },
  };
}

/**
 * Calls `print` at once, so Safari still sees the tap, and resolves true as soon as the browser
 * shows it prints, or false after `waitMs` without a sign. A `print` that throws opened nothing.
 */
export function detectPrintDialog(
  print: () => void,
  signals: PrintDialogSignals = browserPrintSignals(),
  waitMs = PRINT_DIALOG_WAIT_MS,
): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false;
    let stopListening = () => {};
    let stopWaiting = () => {};
    const finish = (opened: boolean) => {
      if (settled) return;
      settled = true;
      stopListening();
      stopWaiting();
      resolve(opened);
    };
    stopListening = signals.listen(() => finish(true));
    try {
      print();
    } catch {
      finish(false);
    }
    if (!settled) stopWaiting = signals.wait(waitMs, () => finish(false));
  });
}

/**
 * The server's PDF of a print route: `<base>pdf/libro/<book>/stampa/<route>?<query>&v=<version>`.
 * The query is the print page's own without `return`, which only says where the back link goes;
 * the version makes a new edition of the book a new address.
 */
export function pdfServerUrl(base: string, bookId: string, route: string, search: string, version: string | undefined): string {
  const params = new URLSearchParams(search);
  params.delete('return');
  if (version) params.set('v', version);
  const query = params.toString();
  const path = route.split('/').map(encodeURIComponent).join('/');
  const root = base.endsWith('/') ? base : `${base}/`;
  return `${root}pdf/libro/${encodeURIComponent(bookId)}/stampa/${path}${query ? `?${query}` : ''}`;
}

/** A PDF by its declared type and its first bytes, so an HTML error page is never shared as one. */
export function looksLikePdf(contentType: string | null, bytes: Uint8Array): boolean {
  const type = (contentType ?? '').split(';')[0].trim().toLowerCase();
  return type === 'application/pdf' && bytes.length >= 4 && String.fromCharCode(...bytes.subarray(0, 4)) === '%PDF';
}

/** How long the server may take to render a print. */
export const SERVER_PDF_TIMEOUT_MS = 60_000;

/**
 * The server's PDF, or null when it has none: another host answers 404, an offline device fails,
 * a slow render times out. Only an abort from the caller rejects.
 */
export async function fetchServerPdf(
  url: string,
  { signal, timeoutMs = SERVER_PDF_TIMEOUT_MS, fetchImpl = fetch }: { signal?: AbortSignal; timeoutMs?: number; fetchImpl?: typeof fetch } = {},
): Promise<Blob | null> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(abort, timeoutMs);
  try {
    const response = await fetchImpl(url, { signal: controller.signal, credentials: 'same-origin' });
    if (response.status !== 200) return null;
    const bytes = new Uint8Array(await response.arrayBuffer());
    return looksLikePdf(response.headers.get('content-type'), bytes) ? new Blob([bytes], { type: 'application/pdf' }) : null;
  } catch (error) {
    if (signal?.aborted) throw error;
    return null;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}

/** The name the share sheet and the saved file show: the page title, without characters file systems refuse. */
export function pdfFileName(title: string): string {
  const printable = [...title].map((c) => (c.charCodeAt(0) < 32 ? ' ' : c)).join('');
  const name = printable.replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim();
  return `${name || 'Stampa'}.pdf`;
}
