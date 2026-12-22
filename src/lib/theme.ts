import { readStored } from './webStorage';

export type Theme = 'light' | 'dark';

function systemTheme(): Theme {
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export const STORAGE_KEY = 'politost-theme';

/** The theme the reader picked with the toggle; without one, the system theme. */
export function initialTheme(): Theme {
  const saved = readStored(STORAGE_KEY);
  return saved === 'dark' || saved === 'light' ? saved : systemTheme();
}

/**
 * Sets the theme before the first render: the loading page would otherwise start light, and the fade of
 * the body's colours would leave its text on a background of almost the same colour.
 */
export function applyInitialTheme() {
  const { body, documentElement } = document;
  body.style.transition = 'none';
  documentElement.setAttribute('data-theme', initialTheme());
  // Reading the style makes the browser take the new colours while the fade is off.
  void getComputedStyle(body).backgroundColor;
  body.style.transition = '';
}
