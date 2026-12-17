import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { shellAssets, stampServiceWorker, type BuiltFile } from './src/lib/serviceWorkerStamp';

const rootDir = path.dirname(fileURLToPath(import.meta.url));

/** `VITE_BASE_PATH=/reader` serves the app from a subfolder. Vite wants a leading and trailing slash. */
function basePath(value: string | undefined): string {
  const trimmed = (value ?? '').trim().replace(/^\/+|\/+$/g, '');
  return trimmed ? `/${trimmed}/` : '/';
}

/** Writes this build's id and the files to cache on install into dist/sw.js (src/lib/serviceWorkerStamp.ts). */
function stampServiceWorkerPlugin(): Plugin {
  return {
    name: 'stamp-service-worker',
    apply: 'build',
    writeBundle(options, bundle) {
      const outDir = options.dir ?? path.join(rootDir, 'dist');
      const swPath = path.join(outDir, 'sw.js');
      const source = readFileSync(swPath, 'utf8');
      // Every built file name carries its content hash, so any change to the app gives a new id.
      const build = createHash('sha256').update(Object.keys(bundle).sort().join('\n')).update(source).digest('hex').slice(0, 12);
      // The book pages, and the builtin example book whose chapters are chunks of their own.
      const isShellRoot = (id: string) => id.endsWith('/src/pages/SmartbookPage.tsx') || id.includes('/src/content/');
      const assets = shellAssets(bundle as unknown as Record<string, BuiltFile>, isShellRoot);
      writeFileSync(swPath, stampServiceWorker(source, build, assets));
    },
  };
}

export default defineConfig(({ mode }) => ({
  base: basePath(loadEnv(mode, rootDir, 'VITE_').VITE_BASE_PATH),
  plugins: [react(), stampServiceWorkerPlugin()],
  resolve: {
    alias: {
      '@politost/content-core': path.resolve(rootDir, 'packages/content-core/src/index.ts'),
    },
    dedupe: ['react', 'react-dom'],
  },
  worker: {
    format: 'es',
  },
  build: {
    assetsInlineLimit(filePath) {
      if (filePath.endsWith('.svg')) return false;
      // An inlined font is a data: URL, which the CSP (font-src 'self') blocks.
      if (/\.(woff2?|ttf)$/.test(filePath)) return false;
    },
    // No manualChunks. Monaco and Plotly are already behind dynamic imports
    // (the lab and the graphs). A named chunk absorbs a module the entry also
    // needs, so the library downloads that chunk before it can render.
  },
  server: {
    proxy: {
      '/api': 'http://localhost:8001',
      '/users': 'http://localhost:8001',
      // API auth only — do not proxy SPA routes (/auth, /auth/callback, …)
      '/auth/jwt': 'http://localhost:8001',
      '/auth/register': 'http://localhost:8001',
      '/auth/google': 'http://localhost:8001',
    },
  },
}));
