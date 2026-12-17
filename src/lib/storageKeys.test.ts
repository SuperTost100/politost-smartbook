import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const root = new URL('../../', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), 'utf8');

/** Every `..._KEY = '...'` and `DB_NAME = '...'` constant in src, which is how the app names its storage. */
function declaredKeys(): string[] {
  const keys = new Set<string>();
  for (const entry of readdirSync(new URL('src/', root), { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !/\.tsx?$/.test(entry.name) || entry.name.endsWith('.test.ts')) continue;
    const source = readFileSync(`${entry.parentPath}/${entry.name}`, 'utf8');
    for (const [, key] of source.matchAll(/\b(?:\w*_KEY|DB_NAME)\s*=\s*'([^']+)'/g)) keys.add(key);
  }
  return [...keys].sort();
}

/** Used only by the platform build (`VITE_PLATFORM_ENABLED`), so the public cookie policy leaves it out. */
const PLATFORM_ONLY = new Set(['politost-oauth-next']);

test('the cookie policies and the README name every storage key the app declares', () => {
  const keys = declaredKeys();
  assert.ok(keys.includes('politost-theme') && keys.includes('politost-smartbook'), `found: ${keys.join(', ')}`);
  const docs = { 'src/legal/cookie.platform.it.md': read('src/legal/cookie.platform.it.md'), 'README.md': read('README.md') };
  const publicPolicy = read('src/legal/cookie.it.md');
  for (const key of keys) {
    for (const [path, text] of Object.entries(docs)) assert.ok(text.includes(`\`${key}\``), `${path} does not mention ${key}`);
    if (!PLATFORM_ONLY.has(key)) assert.ok(publicPolicy.includes(`\`${key}\``), `src/legal/cookie.it.md does not mention ${key}`);
  }
});
