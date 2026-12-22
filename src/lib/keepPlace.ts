import { flushSync } from 'react-dom';
import { ptsbLayout } from '../../design-system/theme/ptsb-tokens';
import { anchorAt, anchorElement } from './scrollAnchor';
import { pinIntoView } from './scrollPin';

/**
 * Runs `change`, which opens or closes the proofs and worked solutions of the whole chapter, and keeps
 * the text at the top of the screen where it is. Browsers hold it by themselves only while its block
 * stays on the page, and Safari does not hold it at all. A reader inside a part that closes is left at
 * that part's row.
 */
export function keepPlaceWhile(change: () => void): void {
  const article = document.querySelector('.chapter-content');
  const under = ptsbLayout.headerHeight + 8;
  const box = article?.getBoundingClientRect();
  const anchor = article && box && anchorAt(article, '', box.left + box.width / 2, under);
  const block = anchor && anchorElement(article, anchor);
  if (!block) {
    change();
    return;
  }
  const fold = anchor.fold === undefined ? null : block.querySelectorAll<HTMLDetailsElement>('details.sb-box-fold')[anchor.fold];
  const top = block.getBoundingClientRect().top;
  const foldTop = fold?.getBoundingClientRect().top ?? 0;
  flushSync(change);
  if (fold && !fold.open) pinIntoView(fold, 'instant', Math.max(foldTop, under));
  else pinIntoView(block, 'instant', top);
}
