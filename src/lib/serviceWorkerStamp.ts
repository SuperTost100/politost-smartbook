/**
 * Build-time step for public/sw.js, run by the plugin in vite.config.ts. It writes the build id and
 * the files the worker caches on install into the worker, so every deploy changes sw.js: the
 * browser then installs the new worker, which caches that build's files and deletes older caches.
 */
const BUILD_LINE = "const BUILD = 'dev';";
const ASSETS_LINE = 'const BUILD_ASSETS = [];';

/** The fields of a Rollup/Rolldown output chunk this step reads. */
export interface BuiltFile {
  type: 'chunk' | 'asset';
  fileName: string;
  isEntry?: boolean;
  facadeModuleId?: string | null;
  imports?: string[];
  viteMetadata?: { importedCss?: Set<string> };
}

/**
 * The scripts and stylesheets needed to open the app and a book without the network: the entry
 * and the chunks matched by `isShellRoot`, with everything they import statically. Lazy parts
 * such as the lab, the graphs and the print page are cached once a student opens them.
 */
export function shellAssets(bundle: Record<string, BuiltFile>, isShellRoot: (moduleId: string) => boolean): string[] {
  const files = new Set<string>();
  const visit = (fileName: string) => {
    const file = bundle[fileName];
    if (!file || file.type !== 'chunk' || files.has(fileName)) return;
    files.add(fileName);
    for (const css of file.viteMetadata?.importedCss ?? []) files.add(css);
    for (const imported of file.imports ?? []) visit(imported);
  };
  for (const file of Object.values(bundle)) {
    if (file.type === 'chunk' && (file.isEntry || (file.facadeModuleId && isShellRoot(file.facadeModuleId)))) visit(file.fileName);
  }
  return [...files].sort();
}

export function stampServiceWorker(source: string, build: string, assets: string[]): string {
  if (!source.includes(BUILD_LINE) || !source.includes(ASSETS_LINE)) {
    throw new Error('sw.js: the BUILD and BUILD_ASSETS lines the build replaces are missing');
  }
  return source
    .replace(BUILD_LINE, `const BUILD = ${JSON.stringify(build)};`)
    .replace(ASSETS_LINE, `const BUILD_ASSETS = ${JSON.stringify(assets)};`);
}
