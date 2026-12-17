import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readStored, removeStored, writeStored } from './webStorage.ts';

const blocked = () => {
  throw new DOMException('The operation is insecure.', 'SecurityError');
};

afterEach(() => {
  delete (globalThis as Record<string, unknown>).localStorage;
  delete (globalThis as Record<string, unknown>).sessionStorage;
});

test('blocked site data: the storage getter throws, and every call falls back instead', () => {
  Object.defineProperty(globalThis, 'localStorage', { get: blocked, configurable: true });
  Object.defineProperty(globalThis, 'sessionStorage', { get: blocked, configurable: true });
  assert.equal(readStored('k'), null);
  assert.equal(writeStored('k', 'v'), false);
  assert.equal(removeStored('k'), false);
  assert.equal(readStored('k', 'sessionStorage'), null);
  assert.equal(writeStored('k', 'v', 'sessionStorage'), false);
});

test('a full storage refuses the write without throwing', () => {
  const full = { getItem: () => null, setItem: () => { throw new DOMException('full', 'QuotaExceededError'); }, removeItem() {} };
  Object.defineProperty(globalThis, 'localStorage', { value: full, configurable: true });
  assert.equal(writeStored('k', 'v'), false);
});

test('working storage reads, writes and removes', () => {
  const map = new Map<string, string>();
  const s = {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  };
  Object.defineProperty(globalThis, 'sessionStorage', { value: s, configurable: true });
  assert.equal(writeStored('k', 'v', 'sessionStorage'), true);
  assert.equal(readStored('k', 'sessionStorage'), 'v');
  assert.equal(removeStored('k', 'sessionStorage'), true);
  assert.equal(readStored('k', 'sessionStorage'), null);
});
