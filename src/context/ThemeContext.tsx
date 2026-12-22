import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { initialTheme, STORAGE_KEY, type Theme } from '../lib/theme';
import { readStored, writeStored } from '../lib/webStorage';

const ThemeContext = createContext<{
  theme: Theme;
  toggleTheme: () => void;
} | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>(initialTheme);
  // Where storage is blocked the choice can't be saved, so the visit remembers it here.
  const chosen = useRef(false);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  // Until the reader picks a theme, follow the system when it switches (e.g. at sunset).
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => {
      if (!chosen.current && !readStored(STORAGE_KEY)) setTheme(mq.matches ? 'dark' : 'light');
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Changed in another tab: this one follows.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY || e.key === null) setTheme(initialTheme());
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // A preference the reader asked for: storing it needs no consent (no banner).
  const toggleTheme = () => {
    const next = theme === 'light' ? 'dark' : 'light';
    chosen.current = true;
    writeStored(STORAGE_KEY, next);
    setTheme(next);
  };

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider');
  return ctx;
}
