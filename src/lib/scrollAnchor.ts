/**
 * Where the reader was in a chapter, kept per history entry, so going back or forward (or reloading)
 * shows the same text at the same place. The pixel offset the browser restores is not enough: a
 * chapter fills in a piece at a time and the paragraphs off screen have estimated heights, so the
 * same offset shows other text. The anchor names the block at the top of the screen instead.
 */
export interface ScrollAnchor {
  /** The chapter it belongs to, `book/chapter`: the first entry of every tab has the same history key. */
  chapter: string;
  /** The paragraph's id (`p3`). */
  paragraph: string;
  /** The piece of the paragraph (splitContentPieces), and the block in it; -1 for the paragraph's top. */
  piece: number;
  block: number;
  /** The anchor's top, in pixels from the top of the viewport. */
  top: number;
  /**
   * The open fold of the block (a proof or a worked solution, counted in the block) that the reader was
   * reading in. Folds start closed, so the return opens it again: closed, the block is shorter and the
   * same top shows other text.
   */
  fold?: number;
}

const STORAGE_KEY = 'politost-scroll-anchors';
/** History entries kept; the oldest written leave first. */
const MAX_ENTRIES = 100;

type Store = Record<string, ScrollAnchor>;

function readStore(storage: Storage): Store {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(STORAGE_KEY) ?? '{}');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Store) : {};
  } catch {
    return {};
  }
}

function isAnchor(value: unknown): value is ScrollAnchor {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.chapter === 'string' &&
    typeof v.paragraph === 'string' &&
    Number.isInteger(v.piece) &&
    Number.isInteger(v.block) &&
    typeof v.top === 'number' &&
    (v.fold === undefined || Number.isInteger(v.fold))
  );
}

/** sessionStorage, looked up inside the callers' try: the getter itself throws where storage is blocked. */
const sessionStore = () => sessionStorage;

/** Returns whether the anchor was stored: without one, the browser has to restore the scroll by itself. */
export function saveScrollAnchor(entry: string, anchor: ScrollAnchor, getStorage: () => Storage = sessionStore): boolean {
  try {
    const storage = getStorage();
    const store = readStore(storage);
    delete store[entry];
    store[entry] = anchor;
    const keys = Object.keys(store);
    for (const key of keys.slice(0, Math.max(0, keys.length - MAX_ENTRIES))) delete store[key];
    storage.setItem(STORAGE_KEY, JSON.stringify(store));
    return true;
  } catch {
    // Storage full or disabled: the browser's own scroll restoration is what remains.
    return false;
  }
}

export function forgetScrollAnchor(entry: string, getStorage: () => Storage = sessionStore): void {
  try {
    const storage = getStorage();
    const store = readStore(storage);
    if (!(entry in store)) return;
    delete store[entry];
    storage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Storage disabled: nothing was saved either.
  }
}

/** The anchor saved for this history entry, if it belongs to `chapter`. */
export function readScrollAnchor(entry: string, chapter: string, getStorage: () => Storage = sessionStore): ScrollAnchor | undefined {
  try {
    const anchor = readStore(getStorage())[entry];
    return isAnchor(anchor) && anchor.chapter === chapter ? anchor : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The anchor for what is at `y` pixels from the top of the viewport: the block of chapter text there,
 * or the paragraph when the point falls between blocks. Above the first paragraph (the chapter's
 * header) it is the first paragraph where it is now, so a return to the top is a return to the top;
 * below the last paragraph (the end of the chapter, the pager) it is the last paragraph where it is
 * now. Null elsewhere outside the chapter's paragraphs.
 */
export function anchorAt(article: Element, chapter: string, x: number, y: number): ScrollAnchor | null {
  const first = article.querySelector<HTMLElement>('.paragraph-section');
  const firstTop = first?.getBoundingClientRect().top;
  if (first && firstTop !== undefined && y < firstTop) return { chapter, paragraph: first.id, piece: -1, block: -1, top: Math.round(firstTop) };
  const sections = article.querySelectorAll<HTMLElement>('.paragraph-section');
  const last = sections[sections.length - 1];
  const lastBox = last?.getBoundingClientRect();
  if (last && lastBox && y > lastBox.bottom) return { chapter, paragraph: last.id, piece: -1, block: -1, top: Math.round(lastBox.top) };
  // The first element of the chapter at the point: the index drawer can be open over the text on a phone.
  const hit = document.elementsFromPoint(x, y).find((element) => article.contains(element));
  const section = hit?.closest<HTMLElement>('.paragraph-section');
  if (!hit || !section) return null;
  const body = section.querySelector('.paragraph-body');
  const flow = hit.closest('.content-flow');
  let piece = -1;
  let block = -1;
  let element: Element = section;
  if (body && flow && flow.parentElement === body) {
    // Between two blocks the point hits the flow itself: the block just below it is the anchor.
    const child = [...flow.children].find((c) => c.contains(hit)) ?? [...flow.children].find((c) => c.getBoundingClientRect().bottom > y);
    piece = [...body.children].indexOf(flow);
    if (child) {
      block = [...flow.children].indexOf(child);
      element = child;
    }
  }
  const anchor: ScrollAnchor = { chapter, paragraph: section.id, piece, block, top: Math.round(element.getBoundingClientRect().top) };
  const fold = hit.closest('details.sb-box-fold[open]');
  const index = fold && element !== section ? [...element.querySelectorAll('details.sb-box-fold')].indexOf(fold) : -1;
  if (index >= 0) anchor.fold = index;
  return anchor;
}

/** The element an anchor names, once its piece is on the page. */
export function anchorElement(article: Element, anchor: ScrollAnchor): Element | null {
  const section = [...article.querySelectorAll<HTMLElement>('.paragraph-section')].find((s) => s.id === anchor.paragraph);
  if (!section) return null;
  if (anchor.piece < 0) return section;
  const flow = section.querySelector('.paragraph-body')?.children[anchor.piece];
  if (!flow?.classList.contains('content-flow')) return null;
  return anchor.block < 0 ? flow : (flow.children[anchor.block] ?? null);
}

/** Opens the fold the reader was reading in when the anchor was saved, before the anchor is pinned. */
export function reopenAnchorFold(element: Element, anchor: ScrollAnchor): void {
  if (anchor.fold === undefined) return;
  const fold = element.querySelectorAll<HTMLDetailsElement>('details.sb-box-fold')[anchor.fold];
  if (fold) fold.open = true;
}
