/**
 * localStorage and sessionStorage for preferences the reader can live without. Where the browser
 * blocks site data, even reading `window.localStorage` throws a SecurityError, so every access
 * goes through here and falls back to "nothing stored".
 */
type Kind = 'localStorage' | 'sessionStorage';

function store(kind: Kind): Storage | null {
  try {
    return globalThis[kind] ?? null;
  } catch {
    return null;
  }
}

export function readStored(key: string, kind: Kind = 'localStorage'): string | null {
  try {
    return store(kind)?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

/** False when the value could not be kept (storage blocked or full): it then lasts only this page. */
export function writeStored(key: string, value: string, kind: Kind = 'localStorage'): boolean {
  try {
    const s = store(kind);
    s?.setItem(key, value);
    return s !== null;
  } catch {
    return false;
  }
}

export function removeStored(key: string, kind: Kind = 'localStorage'): boolean {
  try {
    const s = store(kind);
    s?.removeItem(key);
    return s !== null;
  } catch {
    return false;
  }
}
