import { useCallback, useEffect, useRef, useState } from 'react';
import {
  detectPrintDialog,
  fetchServerPdf,
  forgetPrintsToPdf,
  pdfFileName,
  printsToPdf,
  rememberPrintsToPdf,
} from '../lib/printFallback';

/**
 * After the sheet is ready, how long a browser known to print nothing waits before it prepares the
 * PDF, so a run of option changes makes one PDF and not one per change.
 */
const BACKGROUND_DELAY_MS = 1000;
/** How long the tab opened on a PDF keeps its address. */
const OPENED_PDF_MS = 60_000;

export type PdfPhase =
  | { kind: 'idle' }
  | { kind: 'making'; done: number; total: number }
  /** The PDF is ready but the tap that asked for it has expired: the next tap shares it. */
  | { kind: 'share'; file: File; signature: string }
  | { kind: 'error'; signature: string };

const IDLE: PdfPhase = { kind: 'idle' };

export interface PdfFallbackInput {
  /** Changes whenever the printed document does: a PDF made for another one is stale. */
  signature: string;
  /** The sheet is complete and the print button is ready. */
  ready: boolean;
  /** Where the server renders this print, or null for a book that must not leave the device. */
  serverUrl: string | null;
  /** The PDF's title and file name, as the browser names a saved PDF: the page title. */
  title: string;
  runningHead: { left: string; right: string };
  /** What a print waits for: images, fonts and the formulas still to flatten. */
  preparePrint: (sheet: HTMLElement) => Promise<unknown>;
}

interface Job {
  signature: string;
  controller: AbortController;
  file: Promise<File>;
  /** Pages drawn so far, for a tap that comes while the PDF is made. */
  progress: { done: number; total: number };
  failed: boolean;
}

function isNamed(error: unknown, name: string): boolean {
  return typeof error === 'object' && error !== null && (error as { name?: unknown }).name === name;
}

/**
 * The print button in a browser whose `window.print()` opens no dialog (docs/Print.md, "Browser
 * support"). `watchPrint` prints and checks that a dialog opened; when none does, the browser is
 * remembered and the button makes a PDF, the server's or the device's, and opens the share sheet,
 * where Print prints it. In a remembered browser the PDF is made as soon as the sheet is ready, so
 * the tap (`tap`) shares at once.
 */
export function usePdfFallback(input: PdfFallbackInput) {
  const latest = useRef(input);
  useEffect(() => {
    latest.current = input;
  });
  const [remembered, setRemembered] = useState(printsToPdf);
  const [phase, setPhase] = useState<PdfPhase>(IDLE);
  const job = useRef<Job | null>(null);
  // A share sheet on screen, or a print waiting for its dialog: another tap waits for them.
  const delivering = useRef(false);
  const watching = useRef(false);
  // A tap that came while the document was still being put together: it makes the PDF once ready.
  const pending = useRef(false);
  // Bumped to try a pending tap again when the document it waited for is already on screen.
  const [retry, setRetry] = useState(0);
  // After the preview closes, nothing it started may begin new work.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  /** The PDF for the document on screen now: the one being made, or a new one. */
  const start = useCallback((): Job => {
    const { signature, serverUrl, title, runningHead, preparePrint } = latest.current;
    const current = job.current;
    // An aborted job never delivers, even when its PDF was finished before the options changed.
    if (current && current.signature === signature && !current.failed && !current.controller.signal.aborted) return current;
    current?.controller.abort();
    const controller = new AbortController();
    const progress = { done: 0, total: 0 };
    const name = pdfFileName(title);
    const file = (async () => {
      // The server renders the catalog's books as Chromium prints them; a device offline skips it.
      if (serverUrl && navigator.onLine) {
        const blob = await fetchServerPdf(serverUrl, { signal: controller.signal });
        if (blob) return new File([blob], name, { type: 'application/pdf' });
      }
      const sheet = document.querySelector<HTMLElement>('.print-sheet');
      if (!sheet) throw new Error('No sheet to print.');
      await preparePrint(sheet);
      controller.signal.throwIfAborted();
      const { makePhonePdf } = await import('./phonePdf');
      const blob = await makePhonePdf(sheet, {
        title,
        runningHead,
        signal: controller.signal,
        onProgress(done, total) {
          progress.done = done;
          progress.total = total;
          if (job.current?.controller === controller) setPhase((p) => (p.kind === 'making' ? { kind: 'making', done, total } : p));
        },
      });
      return new File([blob], name, { type: 'application/pdf' });
    })();
    const next: Job = { signature, controller, file, progress, failed: false };
    file.catch(() => {
      next.failed = true;
    });
    job.current = next;
    return next;
  }, []);

  /** Opens the PDF in a new tab, or in this one where pop-ups are refused. */
  const open = useCallback((file: File, signature: string) => {
    const url = URL.createObjectURL(file);
    if (window.open(url, '_blank')) {
      setTimeout(() => URL.revokeObjectURL(url), OPENED_PDF_MS);
      setPhase(IDLE);
    } else if (navigator.userActivation && !navigator.userActivation.isActive) {
      // Refused because the tap has expired: the next tap opens it.
      URL.revokeObjectURL(url);
      setPhase({ kind: 'share', file, signature });
    } else {
      window.location.assign(url);
    }
  }, []);

  /** The share sheet, whose Print prints the PDF; a browser that cannot share files opens it. */
  const deliver = useCallback(
    async (file: File, signature: string) => {
      if (typeof navigator.share !== 'function' || !navigator.canShare?.({ files: [file] })) {
        open(file, signature);
        return;
      }
      delivering.current = true;
      try {
        await navigator.share({ files: [file], title: latest.current.title });
        setPhase(IDLE);
      } catch (error) {
        // The tap's activation expired while the PDF was made: the next tap shares it.
        if (isNamed(error, 'NotAllowedError')) setPhase({ kind: 'share', file, signature });
        // The student closed the sheet.
        else if (isNamed(error, 'AbortError')) setPhase(IDLE);
        else open(file, signature);
      } finally {
        delivering.current = false;
      }
    },
    [open],
  );

  const makeAndDeliver = useCallback(async (): Promise<void> => {
    if (!mounted.current) return;
    // A document still mounting its parts would give a PDF with parts missing: the tap waits for it.
    if (!latest.current.ready) {
      pending.current = true;
      setPhase({ kind: 'making', done: 0, total: 0 });
      return;
    }
    const current = start();
    setPhase({ kind: 'making', ...current.progress });
    let file: File | null = null;
    try {
      file = await current.file;
    } catch (error) {
      if (!current.controller.signal.aborted) {
        console.warn('PDF non preparato:', error);
        setPhase({ kind: 'error', signature: current.signature });
        return;
      }
    }
    // The options changed while the PDF was made: the tap still asks for a PDF, of the new document.
    if (!file || current.controller.signal.aborted || job.current !== current) {
      if (!mounted.current) return;
      pending.current = true;
      setRetry((n) => n + 1);
      return;
    }
    await deliver(file, current.signature);
  }, [start, deliver]);

  const { signature, ready } = input;
  useEffect(() => {
    if (!ready || !pending.current) return;
    pending.current = false;
    void makeAndDeliver();
  }, [ready, signature, retry, makeAndDeliver]);

  /** Prints with `print`, which must run now (Safari prints only inside the tap), and watches for the dialog. */
  const watchPrint = useCallback(
    (print: () => void) => {
      if (watching.current) return;
      watching.current = true;
      void detectPrintDialog(print).then((opened) => {
        watching.current = false;
        if (!mounted.current) return;
        if (opened) {
          forgetPrintsToPdf();
          setRemembered(false);
          return;
        }
        rememberPrintsToPdf();
        setRemembered(true);
        void makeAndDeliver();
      });
    },
    [makeAndDeliver],
  );

  // A PDF ready to share or an error belongs to the document it was made for.
  const shown: PdfPhase = (phase.kind === 'share' || phase.kind === 'error') && phase.signature !== signature ? IDLE : phase;

  /** The print button's tap. False when the browser prints as usual and the caller should print. */
  const tap = useCallback((): boolean => {
    if (delivering.current || watching.current || shown.kind === 'making') return true;
    if (shown.kind === 'share') {
      void deliver(shown.file, shown.signature);
      return true;
    }
    if (!remembered) return false;
    void makeAndDeliver();
    return true;
  }, [shown, remembered, deliver, makeAndDeliver]);

  // A browser that does open a print dialog, from this page or its own menu, is forgotten.
  useEffect(() => {
    const forget = () => {
      if (!printsToPdf()) return;
      forgetPrintsToPdf();
      setRemembered(false);
    };
    window.addEventListener('beforeprint', forget);
    return () => window.removeEventListener('beforeprint', forget);
  }, []);

  // A remembered browser prepares the PDF of the document on screen, so the tap shares it at once.
  useEffect(() => {
    if (!remembered || !ready) return;
    const timer = setTimeout(() => {
      // A failure here only means the tap makes the PDF again; it shows the error then.
      void start().file.catch((error) => console.warn('PDF in anticipo non preparato:', error));
    }, BACKGROUND_DELAY_MS);
    return () => clearTimeout(timer);
  }, [remembered, ready, signature, start]);

  // A PDF being made for a document no longer on screen, or for a page that closed, stops.
  useEffect(
    () => () => {
      if (job.current?.signature === signature) job.current.controller.abort();
    },
    [signature],
  );

  const status = shown.kind === 'making' ? 'Preparo il PDF…' : shown.kind === 'share' ? 'Il PDF è pronto: premi «Stampa il PDF».' : '';
  return { phase: shown, tap, watchPrint, status };
}
