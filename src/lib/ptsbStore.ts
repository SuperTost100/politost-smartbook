import type { StoredBookBundle } from '../types/ptsb';

const DB_NAME = 'politost-smartbook';
const DB_VERSION = 3;
/** Imported books, keyed by `[userId or '', book id]`, so each account and the signed-out reader keep their own copy. */
const STORE = 'uploaded-books';
/** Books downloaded from the remote catalog, keyed by `id@version`. */
const REMOTE_STORE = 'remote-books';

let connection: Promise<IDBDatabase> | null = null;

const uploadKey = (userId: string | null | undefined, bookId: string): IDBValidKey => [userId ?? '', bookId];

/**
 * One connection for the whole tab. It closes when another tab opens a newer DB_VERSION, so that
 * upgrade is not blocked, and the next call here opens it again.
 */
function openDb(): Promise<IDBDatabase> {
  if (connection) return connection;
  const opening = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result;
      const forget = () => {
        if (connection === opening) connection = null;
      };
      db.onversionchange = () => {
        db.close();
        forget();
      };
      // The browser can close it too, for example when the user clears site data.
      db.onclose = forget;
      resolve(db);
    };
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(REMOTE_STORE)) {
        db.createObjectStore(REMOTE_STORE);
      }
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE);
        return;
      }
      const old = req.transaction!.objectStore(STORE);
      if (old.keyPath === null) return;
      // Up to version 2 the key was `config.id` alone, so one account's import replaced another's.
      // A key path can't change, so the rows move to a new store under their owner's key. If any
      // step fails, the browser aborts the whole upgrade and the version 2 data stays as it was.
      const rows = old.getAll();
      rows.onsuccess = () => {
        db.deleteObjectStore(STORE);
        const store = db.createObjectStore(STORE);
        for (const row of rows.result as StoredBookBundle[]) store.put(row, uploadKey(row.userId, row.config.id));
      };
    };
  });
  connection = opening;
  // A failed open is tried again on the next call.
  opening.catch(() => {
    if (connection === opening) connection = null;
  });
  return opening;
}

function readAll(db: IDBDatabase): Promise<StoredBookBundle[]> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const req = tx.objectStore(STORE).getAll();
    req.onsuccess = () => resolve(req.result as StoredBookBundle[]);
    req.onerror = () => reject(req.error);
  });
}

/** Logged-out listing is rows with no owner. A signed-in user only sees their rows. */
export function filterUploadedForUser(
  rows: StoredBookBundle[],
  userId: string | null,
): StoredBookBundle[] {
  if (!userId) return rows.filter((row) => !row.userId);
  return rows.filter((row) => row.userId === userId);
}

export async function listUploaded(userId: string | null): Promise<StoredBookBundle[]> {
  const db = await openDb();
  return filterUploadedForUser(await readAll(db), userId);
}

export async function removeUploadedForUser(userId: string): Promise<string[]> {
  const db = await openDb();
  const ids = (await readAll(db)).filter((row) => row.userId === userId).map((row) => row.config.id);
  await Promise.all(ids.map((id) => removeUploaded(id, userId)));
  return ids;
}

export async function saveUploaded(bundle: StoredBookBundle): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(bundle, uploadKey(bundle.userId, bundle.config.id));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/** Delete one user's copy of a book; `null` is the signed-out reader's copy. */
export async function removeUploaded(id: string, userId: string | null): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(uploadKey(userId, id));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getRemoteCached(key: string): Promise<StoredBookBundle | undefined> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = db.transaction(REMOTE_STORE, 'readonly').objectStore(REMOTE_STORE).get(key);
    req.onsuccess = () => resolve(req.result as StoredBookBundle | undefined);
    req.onerror = () => reject(req.error);
  });
}

/** Save one version of a remote book and drop the older versions of the same book. */
export async function saveRemoteCached(key: string, bundle: StoredBookBundle): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(REMOTE_STORE, 'readwrite');
    const store = tx.objectStore(REMOTE_STORE);
    const keys = store.getAllKeys();
    keys.onsuccess = () => {
      for (const old of keys.result) {
        if (typeof old === 'string' && old !== key && old.startsWith(`${bundle.config.id}@`)) store.delete(old);
      }
      store.put(bundle, key);
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
