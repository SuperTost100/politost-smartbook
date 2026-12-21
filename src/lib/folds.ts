/**
 * Folded proofs and worked solutions (content format 1.5). Each is a native <details>, so the browser
 * keeps it open or closed and find in page opens a closed one at a match.
 */

/**
 * What every fold of a section does now: open or close. `seq` changes on each command, so a fold the
 * reader toggled by hand follows the next command even when `open` is the same as before.
 */
export interface FoldCommand {
  open: boolean;
  seq: number;
}

/** The stored setting: "open" opens proofs and solutions when a section opens; anything else keeps them closed. */
export function foldsOpenFrom(stored: string | null): boolean {
  return stored === 'open';
}

/**
 * True when the text has something to fold: a proof, or the solution block of an example. A test on
 * the raw text, so the button can show before the parts of a long section are on the page.
 * shortcut: a `:::proof` or `:::solution` line inside a code block counts too and shows a button that
 * finds nothing to open; parse the text if books ever quote the syntax.
 */
export function hasFoldable(texts: string[]): boolean {
  return texts.some((text) => /^:::(?:proof(?:\{.*\})?|solution)[ \t]*$/m.test(text));
}

/** The folds of a section on the page: none, every one open, or at least one closed. */
export function foldsState(root: ParentNode): 'none' | 'open' | 'closed' {
  const folds = root.querySelectorAll<HTMLDetailsElement>('details.sb-box-fold');
  if (folds.length === 0) return 'none';
  for (const fold of folds) if (!fold.open) return 'closed';
  return 'open';
}

/** Opens each closed <details> around `element`, so a link or a landing on it shows it. */
export function openFoldsAround(element: Element): void {
  for (let details = element.parentElement?.closest('details'); details; details = details.parentElement?.closest('details')) {
    if (!details.open) details.open = true;
  }
}
