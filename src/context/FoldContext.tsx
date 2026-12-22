import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { readStored, writeStored } from '../lib/webStorage';
import { keepPlaceWhile } from '../lib/keepPlace';
import { foldsOpenFrom, type FoldCommand } from '../lib/folds';

const STORAGE_KEY = 'politost-folds';

const FoldSettingContext = createContext<{
  /** True when proofs and worked solutions start open ("Aperti"), false for the default "Chiusi". */
  foldsOpen: boolean;
  setFoldsOpen: (open: boolean) => void;
} | null>(null);

/** The reader's "Dimostrazioni e svolgimenti" setting, remembered on the device like the theme. */
export function FoldSettingProvider({ children }: { children: ReactNode }) {
  const [foldsOpen, setOpen] = useState(() => foldsOpenFrom(readStored(STORAGE_KEY)));

  // A preference the reader asked for: storing it needs no consent (no banner). Where storage is
  // blocked, the choice lasts for this visit.
  const setFoldsOpen = (open: boolean) => {
    writeStored(STORAGE_KEY, open ? 'open' : 'closed');
    setOpen(open);
  };

  // Changed in another tab: this one follows, with its text where the reader left it.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY || e.key === null) keepPlaceWhile(() => setOpen(foldsOpenFrom(readStored(STORAGE_KEY))));
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  return <FoldSettingContext.Provider value={{ foldsOpen, setFoldsOpen }}>{children}</FoldSettingContext.Provider>;
}

export function useFoldSetting() {
  const ctx = useContext(FoldSettingContext);
  if (!ctx) throw new Error('useFoldSetting must be used within FoldSettingProvider');
  return ctx;
}

/**
 * What the folds of the open section do: the chapter view sets it from the setting and from its
 * "Apri tutto" button. Outside a chapter (exercise cards) there is none, and folds follow the setting.
 */
const FoldCommandContext = createContext<FoldCommand | null>(null);

export function FoldCommandProvider({ command, children }: { command: FoldCommand; children: ReactNode }) {
  return <FoldCommandContext.Provider value={command}>{children}</FoldCommandContext.Provider>;
}

export function useFoldCommand(): FoldCommand {
  const command = useContext(FoldCommandContext);
  const setting = useContext(FoldSettingContext);
  return command ?? { open: setting?.foldsOpen ?? false, seq: 0 };
}
