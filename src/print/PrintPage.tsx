import { startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useCloudChapter } from '../hooks/useCloudChapter';
import { usePrintShortcut } from '../hooks/usePrintShortcut';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { bookSource, isCloudBook, loadSmartbook } from '../lib/loader';
import { resolveBookAsset } from '../lib/cloudAssets';
import { withLoadedChapter } from '../lib/chapterNav';
import { buildFormulaIndex } from '../lib/parser';
import {
  bookFormulas,
  buildChapterIndex,
  CHAPTER_PARAM,
  FORMULA_INDEX_MIN_CHAPTERS,
  DIFFICULTY_PARAM,
  entryScopeOf,
  scopeDocumentTitle,
  itemsInScope,
  filterByDifficulty,
  findEntry,
  parseDifficulty,
  parseScope,
  plural,
} from '../lib/exerciseNav';
import {
  defaultPrintOptions,
  groupExercises,
  parsePrintOptions,
  PRINT_PARAMS,
  printSummary,
  recallPrintOptions,
  rememberPrintOptions,
  restorePrintOptions,
  writePrintOptions,
  type PrintOptions,
} from '../lib/printOptions';
import { buildPrintUrl, getReturnUrl, type PrintSection } from './routes';
import { PrintDocument, type PrintPart } from './PrintDocument';
import { useProgressiveParts } from './useProgressiveParts';
import { fitWideFormulas } from './fitFormulas';
import { finishFlattening, flattenFormulas } from './flatFormulas';
import { printMathMode } from './printMath';
import { PrintMathmlContext, type PrintMathml } from './formulaMode';
import { usePartMathml, useFormulaMode } from './useFormulaMode';
import type { FormulaMode } from '../lib/printFormulaMode';
import { FastPrintNotice } from './FastPrintNotice';
import { linkPrintRefs } from '../lib/printLinks';
import { pdfServerUrl } from '../lib/printFallback';
import { usePdfFallback, type PdfPhase } from './usePdfFallback';
import { waitForImages } from './waitForImages';
import {
  bookParts,
  cachedPick,
  chapterParts,
  countPlanExercises,
  exerciseParts,
  formularioParts,
  planBook,
  type ExerciseGroup,
  type PrintContext,
} from './parts';
import {
  PrintOptionsAside,
  PrintOptionsForm,
  PrintOptionsSheet,
  type PrintOptionsFormProps,
  type PrintPanelCounts,
  type PrintPanelKind,
  type PrintSummaryText,
} from './PrintOptionsPanel';
import { BookNotFound } from '../components/BookNotFound';
import { Lockup } from '../components/shell/Lockup';
import { ChevronLeft, Printer, SlidersHorizontal } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useReaderFeatures } from '../context/ReaderConfigContext';
import { ThemeToggle } from '../components/ThemeToggle';
import './styles/shell.css';

interface PrintPageProps {
  kind: PrintSection;
}

/** The panel sits next to the sheet from this width; below it opens from "Opzioni". */
const PANEL_QUERY = '(min-width: 1024px)';

function shortId(id: string): string {
  return id.replace(/-/g, '').slice(0, 8);
}

function buildWatermarkLabel(email: string, userId: string): string {
  const session = new Date().toISOString().slice(0, 16).replace('T', ' ');
  return `${email} · ${shortId(userId)} · ${session}`;
}

/** Run `fn` after the browser has painted the current frame. */
function afterPaint(fn: () => void): void {
  requestAnimationFrame(() => setTimeout(fn, 0));
}

/**
 * Safari and every browser on iOS print only from inside the tap or click: a `window.print()` that
 * runs after an await is dropped without a word. There the print button prints at once.
 */
function printsOnlyFromTheClick(): boolean {
  return navigator.vendor.startsWith('Apple');
}

declare global {
  interface Window {
    /**
     * For the server that renders the print to a PDF (docs/Print.md, "Browser support"): waits for
     * what `window.print()` waits for, once `<html data-print-ready="true">` is set.
     */
    __politostPreparePrint?: () => Promise<void>;
  }
}

interface PrintToolbarProps {
  bookTitle: string;
  sectionLabel: string;
  documentTitle: string;
  returnUrl: string;
  onPrint?: () => void;
  /** False while the document is still being prepared: the print button waits. */
  ready?: boolean;
  /** Nothing to print yet (no chapter chosen): the button stays, disabled. */
  blocked?: boolean;
  printing?: boolean;
  /** The PDF made where the browser cannot print (usePdfFallback). */
  pdf?: PdfPhase;
  /** Read out by screen readers when the PDF's state changes. */
  pdfStatus?: string;
  onOptions?: () => void;
  optionsOpen?: boolean;
}

function PrintToolbar({
  bookTitle,
  sectionLabel,
  documentTitle,
  returnUrl,
  onPrint,
  ready = true,
  blocked = false,
  printing,
  pdf,
  pdfStatus,
  onOptions,
  optionsOpen,
}: PrintToolbarProps) {
  const title = documentTitle ? `${bookTitle} · ${documentTitle}` : bookTitle;
  const making = pdf?.kind === 'making' ? pdf : null;
  const share = pdf?.kind === 'share';
  const state = making ? 'making' : share ? 'share' : 'print';
  return (
    <header className="print-toolbar no-print" aria-label="Barra strumenti anteprima di stampa">
      <Link to="/" className="print-toolbar-brand" aria-label="Libreria PoliTost Smartbook">
        <Lockup />
      </Link>

      <div className="print-toolbar-divider" aria-hidden />

      <div className="print-toolbar-context">
        <span className="print-toolbar-section-label">{sectionLabel}</span>
        <span className="print-toolbar-title" title={title}>
          {title}
        </span>
      </div>

      <div className="print-toolbar-actions">
        <ThemeToggle />
        <Link to={returnUrl} className="print-toolbar-btn print-toolbar-btn--back" aria-label="Torna al libro">
          <ChevronLeft size={16} strokeWidth={1.75} aria-hidden />
          <span className="print-toolbar-btn-label">Torna al libro</span>
        </Link>
        {onOptions && (
          <button
            type="button"
            className="print-toolbar-btn print-toolbar-btn--options"
            aria-haspopup="dialog"
            aria-expanded={optionsOpen}
            onClick={onOptions}
          >
            <SlidersHorizontal size={16} strokeWidth={1.75} aria-hidden />
            <span className="print-toolbar-btn-label">Opzioni</span>
          </button>
        )}
        {onPrint && (
          ready || blocked || making ? (
            // One button through every state, so focus stays on it, and as wide as its widest label.
            <button
              type="button"
              className="print-toolbar-btn print-toolbar-btn--print"
              onClick={onPrint}
              disabled={(printing && !making) || blocked}
              aria-disabled={making ? true : undefined}
              aria-busy={printing || Boolean(making)}
              aria-label={making ? 'Preparo il PDF…' : share ? 'Stampa il PDF' : 'Stampa o salva PDF'}
            >
              <span className="print-toolbar-labels">
                <span data-active={state === 'print' || undefined}>
                  <Printer size={16} strokeWidth={1.75} aria-hidden />
                  <span>
                    Stampa<span className="print-toolbar-btn-extra"> o salva PDF</span>
                  </span>
                </span>
                <span data-active={state === 'share' || undefined}>
                  <Printer size={16} strokeWidth={1.75} aria-hidden />
                  <span>
                    Stampa<span className="print-toolbar-btn-extra"> il PDF</span>
                  </span>
                </span>
                <span data-active={state === 'making' || undefined}>
                  <span className="print-toolbar-spinner" aria-hidden />
                  <span className="print-toolbar-btn-extra">Preparo il PDF…</span>
                  <span className="print-toolbar-count">{making && making.total > 0 ? `${making.done}/${making.total}` : ''}</span>
                </span>
              </span>
            </button>
          ) : (
            <button type="button" className="print-toolbar-btn print-toolbar-btn--print" disabled aria-busy>
              <span className="print-toolbar-spinner" aria-hidden />
              <span className="print-toolbar-preparing">Preparazione…</span>
            </button>
          )
        )}
        <span className="print-toolbar-status" role="status">
          {pdfStatus}
        </span>
      </div>
    </header>
  );
}

function PrintMessage({ tone = 'neutral', children }: { tone?: 'neutral' | 'error'; children: React.ReactNode }) {
  return (
    <div className={`print-message print-message--${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
      {children}
    </div>
  );
}

/** Everything the preview shows for one set of options. */
interface PrintView {
  documentTitle: string;
  sectionLabel: string;
  printable: boolean;
  /** The whole book has a cover part instead of the opener. */
  opener: boolean;
  parts: PrintPart[];
  /** Shown in place of the sheet, with the panel still there (no chapter chosen). */
  message?: string;
  summary: PrintSummaryText;
  counts: PrintPanelCounts;
  /** Null: no options panel (the formula sheet). */
  panel: PrintPanelKind | null;
}

const NO_COUNTS: PrintPanelCounts = { exercises: 0, exercisesPrinted: 0, formulas: 0, exams: 0 };

export function PrintPage({ kind }: PrintPageProps) {
  const { bookId, chapterId } = useParams<{ bookId: string; chapterId?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { watermark: watermarkEnabled } = useReaderFeatures();
  const [printing, setPrinting] = useState(false);
  // Printing waits for the formulas still to flatten, behind "Preparazione…".
  const [finishing, setFinishing] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const wide = useMediaQuery(PANEL_QUERY);

  const data = useMemo(() => (bookId ? loadSmartbook(bookId) : null), [bookId]);
  const cloud = Boolean(bookId && isCloudBook(bookId));
  const {
    chapter: cloudChapter,
    assets: cloudAssets,
    error: cloudError,
    loading: cloudLoading,
  } = useCloudChapter(cloud && kind === 'capitolo', bookId, chapterId, data?.config.chapters);

  const returnUrl = getReturnUrl(searchParams.toString(), bookId ? `/libro/${bookId}` : '/');

  const resolveAsset = useCallback(
    (src: string) => resolveBookAsset(src, { ...(data?.assets ?? {}), ...cloudAssets }, cloud ? bookId : undefined),
    [data?.assets, cloudAssets, cloud, bookId],
  );

  const watermarkLabel = useMemo(
    () => (watermarkEnabled && user ? buildWatermarkLabel(user.email, user.id) : undefined),
    [watermarkEnabled, user],
  );

  const chapter = kind === 'capitolo' ? (cloud ? cloudChapter : data?.chapters.find((c) => c.meta.id === chapterId)) : undefined;

  const printableChapters = useMemo(() => data?.config.chapters.filter((c) => c.printable) ?? [], [data]);
  const printableNumbers = useMemo(() => printableChapters.map((c) => c.number), [printableChapters]);
  const grouped = useMemo(
    () => (data ? groupExercises(data.esercizi, data.config.chapters.map((c) => c.number)) : null),
    [data],
  );
  const formulaIndex = useMemo(() => {
    if (!data) return new Map();
    return buildFormulaIndex(cloud && chapter ? withLoadedChapter(data.chapters, chapter) : data.chapters);
  }, [data, cloud, chapter]);
  const ctx = useMemo<PrintContext>(() => ({ formulaIndex, resolveAsset }), [formulaIndex, resolveAsset]);

  // The sheet follows the URL. A choice shows in the panel at once (`chosen`) and reaches the URL
  // after the next paint, in a transition, so the switch never waits for the sheet to re-render.
  // A preview opened without options in its address starts from the ones last chosen in this book,
  // and writes them in the address.
  const optionsKind = kind === 'formulario' ? null : kind;
  const restored = useMemo(
    () =>
      bookId && optionsKind
        ? restorePrintOptions(searchParams, recallPrintOptions(bookId, printableNumbers), optionsKind, printableNumbers)
        : null,
    [bookId, optionsKind, searchParams, printableNumbers],
  );
  useEffect(() => {
    if (restored) setSearchParams(restored, { replace: true });
  }, [restored, setSearchParams]);
  const docOptions = useMemo(
    () => parsePrintOptions(restored ?? searchParams, printableNumbers),
    [restored, searchParams, printableNumbers],
  );
  const [chosen, setChosen] = useState<PrintOptions | null>(null);
  const options = chosen ?? docOptions;

  const scopeParam = searchParams.get(CHAPTER_PARAM);
  const difficultyParam = searchParams.get(DIFFICULTY_PARAM);

  const describe = useCallback(
    (opts: PrintOptions): PrintView | null => {
      if (!bookId || !data || !grouped) return null;
      switch (kind) {
        case 'capitolo': {
          if (!chapter) return null;
          const n = chapter.meta.number;
          const own = grouped.byChapter.get(n) ?? [];
          const exercises = opts.exercises != null ? cachedPick(own, opts.exercises) : null;
          return {
            documentTitle: `Capitolo ${n}. ${chapter.meta.title}`,
            sectionLabel: data.config.sections.smartbook.label,
            printable: chapter.meta.printable,
            opener: true,
            parts: chapterParts(chapter, exercises, opts.solutions, ctx),
            summary: printSummary({
              chapters: `Capitolo ${n}`,
              exercises: exercises?.length ?? null,
              formulario: false,
              exams: null,
              solutions: opts.solutions,
            }),
            counts: {
              ...NO_COUNTS,
              exercises: own.length,
              exercisesPrinted: exercises?.length ?? own.length,
            },
            panel: 'capitolo',
          };
        }
        case 'libro': {
          const chapters = data.chapters.filter((c) => c.meta.printable);
          const plan = planBook(chapters, grouped, data.esami, opts);
          const all = planBook(chapters, grouped, data.esami, { ...opts, exercises: 'tutti' });
          const counts: PrintPanelCounts = {
            exercises: countPlanExercises(all) ?? 0,
            exercisesPrinted: countPlanExercises(planBook(chapters, grouped, data.esami, { ...opts, exercises: opts.exercises ?? 'tutti' })) ?? 0,
            formulas: plan.chapters.reduce((total, c) => total + c.formulas.length, 0),
            exams: data.esami.length,
          };
          const base = {
            documentTitle: 'Tutto il libro',
            sectionLabel: 'Libro completo',
            printable: true,
            opener: false,
            counts,
            panel: 'libro' as const,
          };
          if (plan.chapters.length === 0) {
            return {
              ...base,
              parts: [],
              message: 'Nessun capitolo scelto. Scegli almeno un capitolo nelle opzioni per vedere l’anteprima.',
              summary: { main: 'Nessun capitolo scelto', sub: 'Scegli almeno un capitolo da stampare.', empty: true },
            };
          }
          const summary = printSummary({
            chapters: plural(plan.chapters.length, 'capitolo', 'capitoli'),
            exercises: countPlanExercises(plan),
            formulario: plan.formulario,
            exams: plan.exams?.length ?? null,
            solutions: opts.solutions,
          });
          const contents = `${summary.main}${summary.sub ? `. ${summary.sub}` : ''}.`;
          return { ...base, parts: bookParts(data.config, plan, opts.solutions, contents, ctx), summary };
        }
        case 'formulario': {
          const label = data.config.sections.formulario.label;
          // The chapter on screen, or every chapter with formulas; a book without the index prints them all.
          const index = buildChapterIndex(bookFormulas(data.chapters), data.config.chapters, FORMULA_INDEX_MIN_CHAPTERS);
          const scope = parseScope(scopeParam, index, 'tutte');
          const chapters = index
            ? data.chapters.filter((ch) => (typeof scope === 'number' ? ch.meta.number === scope : ch.formulas.length > 0))
            : data.chapters;
          return {
            documentTitle: scopeDocumentTitle(label, findEntry(index, scope), null),
            sectionLabel: label,
            printable: true,
            opener: true,
            parts: formularioParts(chapters, typeof scope !== 'number'),
            summary: { main: '', sub: '' },
            counts: NO_COUNTS,
            panel: null,
          };
        }
        case 'esercizi':
        case 'esami': {
          const label = data.config.sections[kind].label;
          // The same chapter and difficulty as the page the student printed from.
          const all = kind === 'esercizi' ? data.esercizi : data.esami;
          const index = kind === 'esercizi' ? buildChapterIndex(all, data.config.chapters) : null;
          const scope = parseScope(scopeParam, index, 'tutti');
          const difficulty = parseDifficulty(difficultyParam);
          const list = filterByDifficulty(itemsInScope(all, index, scope), difficulty);
          const groups: ExerciseGroup[] =
            index && (scope == null || scope === 'tutti')
              ? index.entries.map((entry) => ({
                  key: `gruppo-${entry.scope}`,
                  title: entry.number != null ? `Capitolo ${entry.number}. ${entry.title}` : entry.title,
                  label: entry.number != null ? `gli esercizi del capitolo ${entry.number}` : 'gli esercizi senza capitolo',
                  exercises: list.filter((ex) => entryScopeOf(ex, index) === entry.scope),
                }))
              : [{ key: kind, label: kind === 'esercizi' ? 'gli esercizi' : "le prove d'esame", exercises: list }];
          return {
            documentTitle: scopeDocumentTitle(label, findEntry(index, scope), difficulty),
            sectionLabel: label,
            printable: true,
            opener: true,
            parts: exerciseParts(groups, kind, opts.solutions, ctx),
            summary: printSummary({
              exercises: kind === 'esercizi' ? list.length : null,
              formulario: false,
              exams: kind === 'esami' ? list.length : null,
              solutions: opts.solutions,
            }),
            counts: NO_COUNTS,
            panel: kind,
          };
        }
      }
    },
    [bookId, data, grouped, kind, chapter, ctx, scopeParam, difficultyParam],
  );

  const view = useMemo(() => describe(options), [describe, options]);
  const doc = useMemo(() => describe(docOptions), [describe, docOptions]);

  // The formula mode (docs/Print.md, "Formule"). `applied` is the mode the sheet prints with: it
  // stays on the last known one while fast print loads, and the sheet waits for the first.
  const formulaMode = useFormulaMode();
  // An action of the line above the sheet changes the mode, which replaces the line or removes it:
  // focus goes to the new line, or to the sheet below it, instead of falling to the page.
  const noticeRef = useRef<HTMLElement>(null);
  const focusAfterChoice = useRef(false);
  const { choose } = formulaMode;
  const chooseFromNotice = useCallback(
    (mode: FormulaMode) => {
      focusAfterChoice.current = true;
      choose(mode);
    },
    [choose],
  );
  const chosenMode = formulaMode.decision?.mode;
  useEffect(() => {
    if (!focusAfterChoice.current) return;
    focusAfterChoice.current = false;
    const sheet = document.querySelector<HTMLElement>('.print-sheet');
    if (!noticeRef.current && sheet) sheet.tabIndex = -1;
    (noticeRef.current ?? sheet)?.focus();
  }, [chosenMode]);
  // Functions in state go through updaters: React would call them as initializers.
  const [applied, setApplied] = useState<PrintMathml | null | undefined>(() => formulaMode.mathml);
  if (formulaMode.mathml !== undefined && formulaMode.mathml !== applied) setApplied(() => formulaMode.mathml);
  const modeKnown = applied !== undefined;
  const loadingMode = modeKnown && formulaMode.mathml === undefined;

  // The browser names the saved PDF after document.title.
  useEffect(() => {
    if (!data || !view) return;
    const previous = document.title;
    document.title = `${data.config.title} · ${view.documentTitle}`;
    return () => {
      document.title = previous;
    };
  }, [data, view]);

  const mathMode = printMathMode(searchParams);

  // Ctrl+P while the document is still being prepared waits for it. Left to the browser, it would
  // print the parts mounted so far.
  const printQueued = useRef(false);
  // Whether the sheet holds the whole document for the options chosen now.
  const completeRef = useRef(false);
  // A print on its way to the dialog. The shortcut, unlike the button, stays live meanwhile, and a
  // second press would open a second dialog after the first.
  const printingRef = useRef(false);
  // The print a queued Ctrl+P makes once the document is ready: it watches for the dialog, set below.
  const queuedPrint = useRef(() => window.print());

  /**
   * What a print waits for, here and on the server (`__politostPreparePrint`): the sheet's images and
   * fonts, and the formulas still to flatten. Resolves true when it had to flatten, which takes long
   * enough for the options to change meanwhile.
   */
  const preparePrint = useCallback(
    async (sheet: HTMLElement): Promise<boolean> => {
      await waitForImages(sheet);
      await document.fonts?.ready;
      // Flattening the formulas left takes far less time than it saves the browser when it prints,
      // so they are flattened first (docs/Print.md). A fast-print sheet has KaTeX only where Temml
      // failed, usually nowhere.
      if (mathMode !== 'flat' || sheet.dataset.math === 'flat' || !sheet.querySelector('.katex')) return false;
      setFinishing(true);
      try {
        await finishFlattening(sheet);
      } finally {
        setFinishing(false);
      }
      return true;
    },
    [mathMode],
  );

  /** Prepares the sheet and calls `print`, which opens the dialog and watches for it. */
  const handlePrint = useCallback(async (print: () => void) => {
    // No sheet means a message took its place (no chapter chosen, for example): nothing to print.
    const sheet = document.querySelector<HTMLElement>('.print-sheet');
    if (!sheet) return;
    // The button shows ready once images and fonts have loaded, so the print loses nothing; formulas
    // not flattened yet print as KaTeX drew them, which looks the same but prints slower.
    if (printsOnlyFromTheClick()) {
      print();
      return;
    }
    // Only the call that owns the print sets and clears the state.
    let owner = false;
    try {
      // The claim comes after an await, because the compiler lint forbids reading a ref in code
      // render might call. A microtask is enough, and it comes before the wait for images, which can
      // last seconds: a second press during that wait must find the print taken.
      await Promise.resolve();
      if (printingRef.current) return;
      printingRef.current = true;
      owner = true;
      setPrinting(true);
      // The options changed while the formulas flattened: the print follows the new document once it is ready.
      if ((await preparePrint(sheet)) && !completeRef.current) {
        printQueued.current = true;
        return;
      }
      print();
    } finally {
      if (owner) {
        printingRef.current = false;
        setPrinting(false);
      }
    }
  }, [preparePrint]);

  // The document is ready to print once every part is mounted and its images and fonts have loaded.
  const parts = useMemo(() => doc?.parts ?? [], [doc]);
  const partKeys = parts.map((p) => p.key);
  const { mounted, pending } = useProgressiveParts(modeKnown ? partKeys : []);
  // A new mode reaches the parts one at a time, as they mount.
  const { mathmlOf, pending: switching } = usePartMathml(partKeys, applied);
  const sheetParts = useMemo(
    () => parts.map((p) => ({ ...p, node: <PrintMathmlContext.Provider value={mathmlOf(p.key)}>{p.node}</PrintMathmlContext.Provider> })),
    [parts, mathmlOf],
  );
  const stale = docOptions !== options;
  const rebuilding = loadingMode || switching !== undefined;
  const complete = Boolean(doc) && modeKnown && pending === undefined && !stale && !rebuilding;
  const signature = `${kind}|${parts.map((p) => p.key).join(',')}|${JSON.stringify(docOptions)}|${applied ? 'mathml' : 'katex'}`;
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  // Before the effect below, which may start a queued print.
  useEffect(() => {
    completeRef.current = complete;
  }, [complete]);
  useEffect(() => {
    if (!complete) return;
    let cancelled = false;
    let resizes: ResizeObserver | undefined;
    void (async () => {
      const sheet = document.querySelector<HTMLElement>('.print-sheet');
      const isCancelled = () => cancelled;
      let flatten = () => {};
      // Every part is mounted, so each reference knows whether its target is printed.
      if (sheet) linkPrintRefs(sheet);
      if (sheet) await waitForImages(sheet);
      await document.fonts?.ready;
      if (cancelled) return;
      if (sheet) {
        await fitWideFormulas(sheet, isCancelled);
        if (cancelled) return;
        flatten = () => {
          if (mathMode === 'flat' && !cancelled) void flattenFormulas(sheet, isCancelled);
        };
        let width = sheet.clientWidth;
        resizes = new ResizeObserver(() => {
          if (sheet.clientWidth === width) return;
          width = sheet.clientWidth;
          void fitWideFormulas(sheet, isCancelled).then(flatten);
        });
        resizes.observe(sheet);
      }
      setLoadedFor(signature);
      // Once the button shows ready: flattening only makes printing faster.
      afterPaint(flatten);
      if (printQueued.current) {
        printQueued.current = false;
        void handlePrint(queuedPrint.current);
      }
    })();
    return () => {
      cancelled = true;
      resizes?.disconnect();
    };
  }, [complete, signature, handlePrint, mathMode]);
  const ready = complete && loadedFor === signature;
  const pendingPart = parts.find((p) => p.key === pending);
  const rebuildText =
    formulaMode.decision?.mode === 'fast' ? 'Aggiorno l’anteprima con la stampa veloce…' : 'Aggiorno l’anteprima con le formule migliori…';
  const progress = ready
    ? null
    : !modeKnown
      ? 'Preparo l’anteprima…'
      : stale
        ? 'Aggiorno l’anteprima…'
        : pendingPart
          ? `Preparo ${pendingPart.label}…`
          : rebuilding
            ? rebuildText
            : 'Carico immagini e caratteri…';

  const setOptions = useCallback(
    (next: PrintOptions) => {
      setChosen(next);
      if (bookId && optionsKind) rememberPrintOptions(bookId, optionsKind, next, printableNumbers);
      afterPaint(() =>
        startTransition(() => {
          setChosen((current) => (current === next ? null : current));
          setSearchParams((prev) => writePrintOptions(prev, next, printableNumbers), { replace: true });
        }),
      );
    },
    [setSearchParams, printableNumbers, bookId, optionsKind],
  );

  // The other route renders in a transition; until then the tabs show the choice and the rest waits.
  const [scopeRequest, setScopeRequest] = useState<{ from: PrintSection; to: 'capitolo' | 'libro' } | null>(null);
  const pendingScope = scopeRequest?.from === kind ? scopeRequest.to : undefined;

  // "Questo capitolo" and "Tutto il libro" keep the exercises and solutions settings and the way back.
  const switchScope = useCallback(
    (scope: 'capitolo' | 'libro') => {
      if (!bookId) return;
      // The whole book also brings back the chapters, formula sheet and exams chosen last time.
      const base = (scope === 'libro' && recallPrintOptions(bookId, printableNumbers)) || defaultPrintOptions(printableNumbers);
      const carried = writePrintOptions(
        new URLSearchParams(),
        { ...base, exercises: options.exercises, solutions: options.solutions },
        printableNumbers,
      );
      let target: string;
      if (scope === 'libro') {
        target = buildPrintUrl(bookId, 'libro', { chapterId });
      } else {
        const from = printableChapters.find((c) => c.id === searchParams.get(PRINT_PARAMS.from));
        const first = printableChapters.find((c) => options.chapters.includes(c.number)) ?? printableChapters[0];
        const to = from ?? first;
        if (!to) return;
        target = buildPrintUrl(bookId, 'capitolo', { chapterId: to.id });
      }
      const [path, search = ''] = target.split('?');
      const params = new URLSearchParams(search);
      for (const [key, value] of carried) params.set(key, value);
      const ret = searchParams.get('return');
      if (ret) params.set('return', ret);
      const query = params.toString();
      setScopeRequest({ from: kind, to: scope });
      afterPaint(() => startTransition(() => navigate(query ? `${path}?${query}` : path, { replace: true })));
    },
    [bookId, chapterId, kind, navigate, options, printableChapters, printableNumbers, searchParams],
  );

  const canPrint = Boolean(view?.printable) && !view?.message && !(cloud && (cloudLoading || cloudError));
  const printReady = ready && !finishing && canPrint;

  // Only the books of the catalog go to the server; imported and platform books stay on the device.
  const source = bookId ? bookSource(bookId) : null;
  const serverUrl =
    bookId && (source === 'builtin' || source === 'remote')
      ? pdfServerUrl(import.meta.env.BASE_URL, bookId, kind === 'capitolo' ? `capitolo/${chapterId}` : kind, searchParams.toString(), data?.config.version)
      : null;
  const pdf = usePdfFallback({
    signature: `${signature}|${mathMode}`,
    ready: printReady,
    serverUrl,
    title: data && doc ? `${data.config.title} · ${doc.documentTitle}` : '',
    runningHead: { left: data?.config.title ?? '', right: doc?.documentTitle ?? '' },
    preparePrint,
  });
  const { tap, watchPrint } = pdf;
  useEffect(() => {
    queuedPrint.current = () => watchPrint(() => window.print());
  }, [watchPrint]);
  // The print button and Ctrl+P: the PDF where the browser cannot print, the dialog elsewhere.
  const printOrShare = useCallback(() => {
    if (!tap()) void handlePrint(() => watchPrint(() => window.print()));
  }, [tap, watchPrint, handlePrint]);

  usePrintShortcut(
    canPrint
      ? () => {
          if (ready) printOrShare();
          else printQueued.current = true;
        }
      : undefined,
  );

  // The readiness contract of the server's renderer (docs/Print.md, "Browser support").
  useEffect(() => {
    if (!printReady) return;
    const root = document.documentElement;
    root.dataset.printReady = 'true';
    return () => {
      delete root.dataset.printReady;
    };
  }, [printReady]);
  // The edition of the book this page printed. It stays while the formulas are flattened, which
  // takes printReady away, so the renderer can read it as soon as __politostPreparePrint resolves.
  const printedVersion = data?.config.version;
  useEffect(() => {
    if (!printedVersion) return;
    const root = document.documentElement;
    root.dataset.printVersion = printedVersion;
    return () => {
      delete root.dataset.printVersion;
    };
  }, [printedVersion]);
  useEffect(() => {
    const prepare = async () => {
      const sheet = document.querySelector<HTMLElement>('.print-sheet');
      if (sheet) await preparePrint(sheet);
    };
    window.__politostPreparePrint = prepare;
    return () => {
      if (window.__politostPreparePrint === prepare) delete window.__politostPreparePrint;
    };
  }, [preparePrint]);

  if (!bookId || !data) return <BookNotFound />;

  const bookTitle = data.config.title;
  const fallbackLabel = data.config.sections.smartbook.label;

  const summary =
    view && formulaMode.decision?.mode === 'fast' && !view.summary.empty
      ? { ...view.summary, note: 'Stampa veloce: formule in un altro carattere' }
      : view?.summary;

  const shell = (content: React.ReactNode, toolbar?: Partial<PrintToolbarProps>, panel?: PrintOptionsFormProps) => (
    <div className="print-page-shell">
      <PrintToolbar
        bookTitle={bookTitle}
        sectionLabel={toolbar?.sectionLabel ?? fallbackLabel}
        documentTitle={toolbar?.documentTitle ?? ''}
        returnUrl={returnUrl}
        onPrint={toolbar?.onPrint}
        ready={toolbar?.ready}
        blocked={toolbar?.blocked}
        printing={printing}
        pdf={pdf.phase}
        pdfStatus={pdf.status}
        onOptions={panel && !wide ? () => setOptionsOpen(true) : undefined}
        optionsOpen={optionsOpen}
      />
      {panel && view ? (
        <div className="print-layout">
          {wide && (
            <PrintOptionsAside summary={summary ?? view.summary}>
              <PrintOptionsForm {...panel} />
            </PrintOptionsAside>
          )}
          <main id="main-content" className="print-canvas">
            {content}
          </main>
          {!wide && (
            <PrintOptionsSheet open={optionsOpen} onClose={() => setOptionsOpen(false)} summary={summary ?? view.summary}>
              <PrintOptionsForm {...panel} />
            </PrintOptionsSheet>
          )}
        </div>
      ) : (
        <main id="main-content" className="print-canvas">
          {content}
        </main>
      )}
    </div>
  );

  if (kind === 'capitolo' && !data.chapters.some((c) => c.meta.id === chapterId)) {
    return shell(<PrintMessage>Capitolo non trovato.</PrintMessage>, { documentTitle: 'Capitolo non trovato' });
  }
  if (kind === 'libro' && cloud) {
    return shell(
      <PrintMessage>Questo libro si stampa un capitolo alla volta. Apri un capitolo e premi l’icona della stampante.</PrintMessage>,
      { documentTitle: 'Tutto il libro', sectionLabel: 'Libro completo' },
    );
  }
  if (kind === 'libro' && printableChapters.length === 0) {
    return shell(<PrintMessage>Nessun capitolo di questo libro è disponibile in versione stampabile.</PrintMessage>, {
      documentTitle: 'Tutto il libro',
      sectionLabel: 'Libro completo',
    });
  }
  if (cloud && cloudLoading) {
    return shell(<PrintMessage>Caricamento del capitolo…</PrintMessage>, { documentTitle: 'Caricamento…' });
  }
  if (cloud && cloudError) {
    return shell(<PrintMessage tone="error">{cloudError}</PrintMessage>, { documentTitle: 'Errore' });
  }
  if (!view || !doc) {
    return shell(<PrintMessage>Contenuto non disponibile per la stampa.</PrintMessage>, { documentTitle: 'Non disponibile' });
  }
  if (!view.printable) {
    return shell(
      <PrintMessage>Questo capitolo non è disponibile in versione stampabile.</PrintMessage>,
      { documentTitle: view.documentTitle, sectionLabel: view.sectionLabel },
    );
  }

  const currentChapter = chapter ?? printableChapters.find((c) => c.id === searchParams.get(PRINT_PARAMS.from));
  const panel: PrintOptionsFormProps | undefined = view.panel
    ? {
        kind: view.panel,
        options,
        onChange: setOptions,
        onScopeChange: cloud ? undefined : switchScope,
        pendingScope,
        chapters: printableChapters,
        currentChapter: currentChapter && ('meta' in currentChapter ? currentChapter.meta : currentChapter),
        counts: view.counts,
        formulas: formulaMode.decision
          ? {
              mode: formulaMode.decision.mode,
              source: formulaMode.decision.source,
              slowDevice: formulaMode.slowDevice,
              onChange: formulaMode.choose,
            }
          : undefined,
      }
    : undefined;

  // The line above the sheet: fast print chosen for this device, or the book's formulas chosen by
  // hand on a device that prints them slowly. A fast device sees only the setting in the panel.
  const decision = formulaMode.decision;
  const notice =
    decision && ((decision.mode === 'fast' && decision.source === 'device') || (decision.mode === 'best' && decision.source === 'chosen' && formulaMode.slowDevice)) ? (
      <FastPrintNotice ref={noticeRef} mode={decision.mode} onChoose={chooseFromNotice} mathml={formulaMode.fast?.formulaMathml ?? null} />
    ) : null;

  return shell(
    view.message ? (
      <PrintMessage>{view.message}</PrintMessage>
    ) : (
      <>
        {pdf.phase.kind === 'error' && <PrintMessage tone="error">Non riesco a preparare il PDF. Riprova.</PrintMessage>}
        {notice}
        <div className="fast-print-stage" data-switching={rebuilding || undefined}>
          {rebuilding && (
            <div className="fast-print-rebuild no-print" aria-hidden>
              <span className="fast-print-rebuild-pill">
                <span className="print-toolbar-spinner" />
                {rebuildText}
              </span>
            </div>
          )}
          <PrintDocument
            bookTitle={bookTitle}
            documentTitle={doc.documentTitle}
            watermarkLabel={watermarkLabel}
            opener={doc.opener}
            parts={sheetParts}
            mounted={mounted}
            progress={progress}
          />
        </div>
      </>
    ),
    {
      documentTitle: view.documentTitle,
      sectionLabel: view.sectionLabel,
      onPrint: () => printOrShare(),
      ready: ready && !finishing,
      blocked: !canPrint,
    },
    panel,
  );
}
