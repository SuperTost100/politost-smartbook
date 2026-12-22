import type { Chapter } from '../types/smartbook';
import { formulaSheetPath } from './sectionRoutes';

/** Replace the shell chapter with the one parsed from fetched markdown. */
export function withLoadedChapter(chapters: Chapter[], loaded: Chapter): Chapter[] {
  let found = false;
  const next = chapters.map((chapter) => {
    if (chapter.meta.id !== loaded.meta.id) return chapter;
    found = true;
    return loaded;
  });
  return found ? next : [...next, loaded];
}

/** Null when the book has no chapter id, so the reader does not navigate to `undefined`. */
export function firstChapterPath(bookId: string, chapters: { id?: string }[]): string | null {
  const id = chapters[0]?.id;
  if (!id) return null;
  return `/libro/${bookId}/capitolo/${id}`;
}

/** Reader-facing label for an internal ref: "chapter/3#p4" → "§3.4", "formula/1.2" → "(1.2)". */
export function refLabel(ref: string): string {
  const chapter = /^chapter\/(\d+)#p(\d+)$/.exec(ref);
  if (chapter) return `§${chapter[1]}.${chapter[2]}`;
  const formula = /^formula\/([\d.]+)$/.exec(ref);
  return formula ? `(${formula[1]})` : ref;
}

/** Where an in-book link of the text leads (`ref:chapter/3#p2`, `ref:formula/2.1`). Undefined for a chapter the book does not have. */
export function refPath(bookId: string, chapters: { id: string; number: number }[], ref: string): string | undefined {
  const formula = /^formula\/([\d.]+)$/.exec(ref);
  if (formula) return formulaSheetPath(bookId, formula[1]);
  const target = /^chapter\/(\d+)#(p\d+)$/.exec(ref);
  const chapter = target && chapters.find((c) => c.number === Number(target[1]));
  return chapter ? `/libro/${bookId}/capitolo/${chapter.id}#${target[2]}` : undefined;
}
