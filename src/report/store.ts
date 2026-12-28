// Where reported spots are kept: in the project's folder `reports/` while the game runs from there (tools/reportServer.ts), otherwise in the browser.
import type { Spot } from './spot';

export interface Store {
  /** Newest first. */
  list(): Promise<Spot[]>;
  /** Without a picture, the one it has stays. */
  save(s: Spot, picture?: Blob): Promise<void>;
  remove(id: string): Promise<void>;
  /** An address for <img>. Those that start with `blob:` have to be given back. */
  picture(id: string): Promise<string | null>;
  /** Do they reach the project by themselves? */
  collected: boolean;
}

const asText = (b: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = () => no(r.error ?? new Error('unreadable picture')); r.readAsDataURL(b); });

export function folder(ask: typeof fetch = (...a) => fetch(...a)): Store {
  const call = async (path: string, init?: RequestInit) => { const r = await ask(`/reports${path}`, init); if (!r.ok) throw new Error(`the server answered ${r.status}`); return r; };
  return {
    collected: true,
    list: async () => (await call('')).json() as Promise<Spot[]>,
    save: async (spot, picture) => { await call(`/${spot.id}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ spot, picture: picture && await asText(picture) }) }); },
    remove: async (id) => { await call(`/${id}`, { method: 'DELETE' }); },
    picture: async (id) => `/reports/${id}.jpg`,
  };
}

export function browser(): Store {
  let open: Promise<IDBDatabase> | null = null;
  const db = () => (open ??= new Promise((ok, no) => { const r = indexedDB.open('reports', 1); r.onupgradeneeded = () => { r.result.createObjectStore('spots', { keyPath: 'id' }); r.result.createObjectStore('pictures'); }; r.onsuccess = () => ok(r.result); r.onerror = () => { open = null; no(r.error); }; }));
  /** One change to both lists: all of it or nothing. */
  const run = async <T>(mode: IDBTransactionMode, f: (spots: IDBObjectStore, pictures: IDBObjectStore) => IDBRequest<T> | void) => {
    const t = (await db()).transaction(['spots', 'pictures'], mode), r = f(t.objectStore('spots'), t.objectStore('pictures'));
    return new Promise<T | undefined>((ok, no) => { t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => no(t.error); });
  };
  return {
    collected: false,
    list: async () => ((await run<Spot[]>('readonly', (s) => s.getAll())) ?? []).sort((a, b) => (a.id < b.id ? 1 : -1)),
    save: async (spot, picture) => { await run('readwrite', (s, p) => { s.put(spot); if (picture) p.put(picture, spot.id); }); },
    remove: async (id) => { await run('readwrite', (s, p) => { s.delete(id); p.delete(id); }); },
    picture: async (id) => { const b = await run<Blob | undefined>('readonly', (_, p) => p.get(id)); return b ? URL.createObjectURL(b) : null; },
  };
}
export const store: Store = import.meta.env.DEV ? folder() : browser();
