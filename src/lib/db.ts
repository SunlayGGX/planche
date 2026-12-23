// Storage on this device (IndexedDB), the same in the desktop app and in the browser version.
import type { Design } from '../core/model.ts';

export type Store = 'designs' | 'thumbs' | 'assets' | 'versions' | 'kv';
export interface Version { key?: number; design: string; at: number; name?: string; data: Design }

let opening: Promise<IDBDatabase> | undefined;
const open = () => (opening ??= new Promise((ok, fail) => {
  const r = indexedDB.open('planche', 1);
  r.onupgradeneeded = () => {
    const d = r.result;
    d.createObjectStore('designs', { keyPath: 'id' });
    d.createObjectStore('assets', { keyPath: 'id' });
    d.createObjectStore('thumbs');
    d.createObjectStore('kv');
    d.createObjectStore('versions', { keyPath: 'key', autoIncrement: true }).createIndex('design', 'design');
  };
  r.onsuccess = () => ok(r.result);
  r.onerror = () => { opening = undefined; fail(r.error); };
}));

async function run<T>(store: Store, mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const tx = (await open()).transaction(store, mode), r = f(tx.objectStore(store));
  return new Promise((ok, fail) => { tx.oncomplete = () => ok(r.result); tx.onabort = tx.onerror = () => fail(tx.error ?? r.error); }); // a write counts once it is on disk
}
export const db = {
  get: <T>(s: Store, key: IDBValidKey) => run<T | undefined>(s, 'readonly', (o) => o.get(key)),
  all: <T>(s: Store) => run<T[]>(s, 'readonly', (o) => o.getAll()),
  put: (s: Store, value: unknown, key?: IDBValidKey) => run(s, 'readwrite', (o) => o.put(value, key)),
  del: (s: Store, key: IDBValidKey) => run(s, 'readwrite', (o) => o.delete(key)),
  versions: (design: string) => run<Version[]>('versions', 'readonly', (o) => o.index('design').getAll(design)),
};

/** Small settings (brand kits, folders, preferences), kept in memory and written through. */
const cache = new Map<string, unknown>(), subs = new Set<() => void>();
let stamp = 0;
/** Changes with every saved setting. */
export const settingsStamp = () => stamp;
export async function loadSettings() {
  const tx = (await open()).transaction('kv'), s = tx.objectStore('kv'), keys = s.getAllKeys(), values = s.getAll();
  await new Promise((ok, fail) => { tx.oncomplete = ok; tx.onerror = fail; });
  keys.result.forEach((k, i) => cache.set(String(k), values.result[i]));
}
export const setting = <T>(key: string, fallback: T): T => (cache.has(key) ? (cache.get(key) as T) : fallback);
export function saveSetting(key: string, value: unknown) { cache.set(key, value); stamp++; subs.forEach((f) => f()); return db.put('kv', value, key); }
export const onSettings = (f: () => void) => { subs.add(f); return () => void subs.delete(f); };
