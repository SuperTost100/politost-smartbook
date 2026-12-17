import { test } from 'node:test';
import assert from 'node:assert/strict';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import type { StoredBookBundle } from '../types/ptsb';

// A real IndexedDB implementation, so the schema upgrade runs as it does in a browser.
const factory = new IDBFactory();
Object.assign(globalThis, { indexedDB: factory, IDBKeyRange });

function row(id: string, userId: string | undefined, title = id): StoredBookBundle {
  return {
    config: { id, title, subject: '', sections: {} as StoredBookBundle['config']['sections'], chapters: [] },
    chapterFiles: { 'chapters/01.md': `# ${title}` },
    eserciziRaw: '', esamiRaw: '', ide: [], grafici: [],
    assets: { 'assets/a.svg': new TextEncoder().encode(`<svg>${title}</svg>`) },
    importedAt: '2026-12-01',
    userId,
  };
}

const request = <T>(req: IDBRequest<T>) => new Promise<T>((resolve, reject) => {
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});

/** The database as the reader left it at DB_VERSION 2: uploads keyed by `config.id` only. */
async function createVersion2(rows: StoredBookBundle[]): Promise<void> {
  const open = factory.open('politost-smartbook', 2);
  open.onupgradeneeded = () => {
    open.result.createObjectStore('uploaded-books', { keyPath: 'config.id' });
    open.result.createObjectStore('remote-books');
  };
  const db = await request(open);
  const tx = db.transaction(['uploaded-books', 'remote-books'], 'readwrite');
  for (const r of rows) tx.objectStore('uploaded-books').put(r);
  tx.objectStore('remote-books').put(row('cloud', undefined), 'cloud@1.0.0');
  await new Promise((resolve) => { tx.oncomplete = resolve; });
  db.close();
}

test('upgrading keeps every user\'s rows, then the same book id no longer collides across users', async () => {
  await createVersion2([row('a', 'user-a'), row('b', 'user-b'), row('anon', undefined), row('shared', 'user-b', 'B copy')]);
  const store = await import('./ptsbStore.ts');

  assert.deepEqual((await store.listUploaded('user-a')).map((r) => r.config.id), ['a']);
  assert.deepEqual((await store.listUploaded('user-b')).map((r) => r.config.id).sort(), ['b', 'shared']);
  assert.deepEqual((await store.listUploaded(null)).map((r) => r.config.id), ['anon']);
  const migrated = (await store.listUploaded('user-b')).find((r) => r.config.id === 'shared')!;
  assert.equal(migrated.config.title, 'B copy');
  assert.equal(new TextDecoder().decode(migrated.assets!['assets/a.svg']), '<svg>B copy</svg>', 'assets survive the copy');
  assert.equal((await store.getRemoteCached('cloud@1.0.0'))?.config.id, 'cloud', 'the catalog copies are untouched');

  // The failing case of the audit: a signed-out import, then the same book for a signed-in user.
  await store.saveUploaded(row('shared', undefined, 'anon copy'));
  await store.saveUploaded(row('shared', 'user-a', 'A copy'));
  assert.equal((await store.listUploaded(null)).find((r) => r.config.id === 'shared')?.config.title, 'anon copy');
  assert.equal((await store.listUploaded('user-b')).find((r) => r.config.id === 'shared')?.config.title, 'B copy');

  // Signing user A out deletes only A's rows.
  assert.deepEqual((await store.removeUploadedForUser('user-a')).sort(), ['a', 'shared']);
  assert.deepEqual((await store.listUploaded(null)).map((r) => r.config.id).sort(), ['anon', 'shared']);
  assert.deepEqual((await store.listUploaded('user-b')).map((r) => r.config.id).sort(), ['b', 'shared']);

  // Removing a book from Home deletes the copy of whoever is signed in.
  await store.removeUploaded('shared', null);
  assert.deepEqual((await store.listUploaded(null)).map((r) => r.config.id), ['anon']);
  assert.deepEqual((await store.listUploaded('user-b')).map((r) => r.config.id).sort(), ['b', 'shared']);
});
