import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { buildId as buildIdWith, shellAssets, stampServiceWorker, type BuiltFile } from './serviceWorkerStamp.ts';

const buildId = (names: string[], files: Record<string, string>) => buildIdWith(names, files, createHash('sha256'));

const chunk = (fileName: string, extra: Partial<BuiltFile> = {}): BuiltFile => ({ type: 'chunk', fileName, imports: [], ...extra });

test('the shell is the entry and the book page with their static imports, not the lazy parts', () => {
  const bundle: Record<string, BuiltFile> = {
    'assets/index-1.js': chunk('assets/index-1.js', { isEntry: true, imports: ['assets/react-2.js'], viteMetadata: { importedCss: new Set(['assets/index-3.css']) } }),
    'assets/react-2.js': chunk('assets/react-2.js'),
    'assets/SmartbookPage-4.js': chunk('assets/SmartbookPage-4.js', { facadeModuleId: '/app/src/pages/SmartbookPage.tsx', imports: ['assets/react-2.js', 'assets/src-5.js'] }),
    'assets/src-5.js': chunk('assets/src-5.js', { imports: ['assets/src-5.js'] }),
    'assets/IdeView-6.js': chunk('assets/IdeView-6.js', { facadeModuleId: '/app/src/components/IdeView.tsx' }),
    'assets/index-3.css': { type: 'asset', fileName: 'assets/index-3.css' },
  };
  assert.deepEqual(shellAssets(bundle, (id) => id.endsWith('/src/pages/SmartbookPage.tsx')), [
    'assets/SmartbookPage-4.js', 'assets/index-1.js', 'assets/index-3.css', 'assets/react-2.js', 'assets/src-5.js',
  ]);
});

test('the real sw.js is stamped with the build id and its assets', () => {
  const source = readFileSync(new URL('../../public/sw.js', import.meta.url), 'utf8');
  const stamped = stampServiceWorker(source, 'b1', ['assets/index-Ab12.js']);
  assert.match(stamped, /const BUILD = "b1";/);
  assert.match(stamped, /const BUILD_ASSETS = \["assets\/index-Ab12\.js"\];/);
  assert.notEqual(stampServiceWorker(source, 'b2', []), stamped, 'another build gives another worker');
  assert.throws(() => stampServiceWorker('const CACHE = 1;', 'b1', []), /BUILD/);
});

test('the build id changes when a file that keeps its name changes, such as the manifest', () => {
  const names = ['assets/index-Ab12.js', 'index.html'];
  const files = { 'index.html': '<html>', 'manifest.webmanifest': '{"name":"A"}', 'sw.js': 'sw' };
  const id = buildId(names, files);
  assert.equal(buildId([...names].reverse(), { ...files }), id, 'the order of the names does not matter');
  assert.notEqual(buildId(names, { ...files, 'manifest.webmanifest': '{"name":"B"}' }), id);
  assert.notEqual(buildId(names, { ...files, 'index.html': '<html lang="it">' }), id);
  assert.notEqual(buildId(['assets/index-Cd34.js', 'index.html'], files), id);
});
