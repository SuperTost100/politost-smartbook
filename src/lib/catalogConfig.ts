import type { GraficoConfig, IdeSnippet, SectionKey, SmartbookConfig } from '../types/smartbook';

/** The names the builtin book uses, for a section a book turns on without naming it. */
const SECTION_LABELS: Record<SectionKey, string> = {
  smartbook: 'Capitoli',
  formulario: 'Formulario',
  esercizi: 'Esercizi',
  esami: "Prove d'esame",
  ide: 'Laboratorio',
  grafici: 'Grafici & Calcoli',
  risposte: 'Soluzioni',
};

export interface CatalogSectionFlag {
  enabled: boolean;
  label?: string;
}

export interface CatalogConfigInput {
  id: string;
  title: string;
  subject: string;
  access: string;
  chapters?: Array<{ id: string; number: number; title: string; file: string; printable?: boolean }>;
  sections?: Partial<Record<SectionKey, CatalogSectionFlag>>;
  esercizi?: string;
  esami?: string;
  ide?: IdeSnippet[];
  grafici?: GraficoConfig[];
  assets?: Record<string, string>;
}

function sectionFlag(sections: CatalogConfigInput['sections'], key: SectionKey): SmartbookConfig['sections'][SectionKey] {
  const flag = sections?.[key];
  const enabled = flag && typeof flag.enabled === 'boolean' ? flag.enabled : key === 'smartbook';
  const label = typeof flag?.label === 'string' && flag.label.trim() ? flag.label : SECTION_LABELS[key];
  return { enabled, label };
}

/**
 * Every section with a valid flag. The validator only warns about a missing or partial
 * `sections`, so imported and catalog books can lack some: those stay off, chapters on.
 */
export function sectionsWithFallback(sections: CatalogConfigInput['sections']): SmartbookConfig['sections'] {
  return {
    smartbook: sectionFlag(sections, 'smartbook'),
    formulario: sectionFlag(sections, 'formulario'),
    esercizi: sectionFlag(sections, 'esercizi'),
    esami: sectionFlag(sections, 'esami'),
    ide: sectionFlag(sections, 'ide'),
    grafici: sectionFlag(sections, 'grafici'),
    risposte: sectionFlag(sections, 'risposte'),
  };
}

export function catalogEntryToConfig(entry: CatalogConfigInput): SmartbookConfig {
  return {
    id: entry.id,
    title: entry.title,
    subject: entry.subject,
    access: entry.access === 'licensed' ? 'licensed' : 'public',
    sections: sectionsWithFallback(entry.sections),
    chapters: (entry.chapters ?? []).map((chapter) => ({
      ...chapter,
      printable: chapter.printable ?? true,
    })),
  };
}

function sectionEnabled(entry: CatalogConfigInput, key: SectionKey): boolean {
  return entry.sections?.[key]?.enabled === true;
}

/** Payloads load only when the matching flag is on. A flag alone stays empty. */
export function catalogPayloads(entry: CatalogConfigInput): {
  eserciziRaw: string;
  esamiRaw: string;
  ide: IdeSnippet[];
  grafici: GraficoConfig[];
} {
  return {
    eserciziRaw: sectionEnabled(entry, 'esercizi') ? (entry.esercizi ?? '') : '',
    esamiRaw: sectionEnabled(entry, 'esami') ? (entry.esami ?? '') : '',
    ide: sectionEnabled(entry, 'ide') ? (entry.ide ?? []) : [],
    grafici: sectionEnabled(entry, 'grafici') ? (entry.grafici ?? []) : [],
  };
}

export function catalogAssets(entry: CatalogConfigInput): Record<string, string> {
  const assets: Record<string, string> = {};
  for (const [key, value] of Object.entries(entry.assets ?? {})) {
    if (typeof value === 'string') assets[key] = value;
  }
  return assets;
}
