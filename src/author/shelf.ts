/**
 * Where drafts are kept: in this browser (IndexedDB), falling back to memory when the browser
 * refuses, exactly as the player's own storage does. Nothing here touches the network.
 *
 * One record per draft, under the draft's id: the draft itself and the line the list of drafts
 * shows for it. A write names the revision its copy was loaded at; when the record on the shelf
 * is newer than that (a second tab or window wrote meanwhile), nothing is written.
 */
import type { DraftInfo, DraftShelf } from '../guide/guideStore';

/** A small asynchronous key-value store. */
export interface AsyncKv {
  get(key: string): Promise<unknown>;
  put(key: string, value: unknown): Promise<void>;
  delete(key: string): Promise<void>;
  keys(): Promise<string[]>;
}

const DB_NAME = 'assembly-guide';
const STORE = 'drafts';

/**
 * The browser's own database: "assembly-guide", one store "drafts". With no factory (a browser
 * that has none, or the page was asked not to use it) every call rejects, and draftShelf falls
 * back to memory.
 */
export function idbKv(factory: IDBFactory | null | undefined, name: string = DB_NAME): AsyncKv {
  let opening: Promise<IDBDatabase> | null = null;
  const open = (): Promise<IDBDatabase> => {
    if (!factory) return Promise.reject(new Error('This browser will not keep drafts.'));
    opening ??= new Promise<IDBDatabase>((done, fail) => {
      let request: IDBOpenDBRequest;
      try {
        request = factory.open(name, 1);
      } catch (error) {
        fail(error instanceof Error ? error : new Error(String(error)));
        return;
      }
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE);
      };
      request.onsuccess = () => done(request.result);
      request.onerror = () => fail(request.error ?? new Error('The database could not be opened.'));
      request.onblocked = () => fail(new Error('The database is in use by another page.'));
    });
    // A failed opening is tried again on the next call.
    opening.catch(() => (opening = null));
    return opening;
  };
  const run = async <T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
    const db = await open();
    return new Promise<T>((done, fail) => {
      let request: IDBRequest<T>;
      try {
        request = work(db.transaction(STORE, mode).objectStore(STORE));
      } catch (error) {
        fail(error instanceof Error ? error : new Error(String(error)));
        return;
      }
      request.onsuccess = () => done(request.result);
      request.onerror = () => fail(request.error ?? new Error('The database refused.'));
    });
  };
  return {
    get: (key) => run('readonly', (store) => store.get(key) as IDBRequest<unknown>),
    put: async (key, value) => void (await run('readwrite', (store) => store.put(value, key))),
    delete: async (key) => void (await run('readwrite', (store) => store.delete(key))),
    keys: async () => (await run('readonly', (store) => store.getAllKeys())).map(String),
  };
}

/** A store that lasts as long as the page: for tests, and for a browser that refuses to keep anything. */
export function memoryKv(): AsyncKv {
  const held = new Map<string, unknown>();
  return {
    get: (key) => Promise.resolve(held.get(key)),
    put: (key, value) => {
      held.set(key, value);
      return Promise.resolve();
    },
    delete: (key) => {
      held.delete(key);
      return Promise.resolve();
    },
    keys: () => Promise.resolve([...held.keys()]),
  };
}

interface Kept {
  info: DraftInfo;
  draft: unknown;
}
const isKept = (value: unknown): value is Kept => {
  if (typeof value !== 'object' || value === null) return false;
  const info = (value as { info?: Partial<DraftInfo> }).info;
  return typeof info === 'object' && info !== null && typeof info.id === 'string' && typeof info.guideId === 'string' && typeof info.rev === 'number';
};

/**
 * The shelf of drafts over a store. Should the store refuse (a private window, a locked-down
 * profile, no room), everything from then on is kept in `fallback` (memory) and each write says
 * so (`kept: 'memory'`), so the page can tell the author to save a file.
 */
export function draftShelf(kv: AsyncKv, fallback: AsyncKv = memoryKv()): DraftShelf {
  let refused = false;
  const store = (): AsyncKv => (refused ? fallback : kv);
  /** Runs against the store; a refusal switches to the fallback for good and runs there. */
  const use = async <T>(work: (store: AsyncKv) => Promise<T>): Promise<T> => {
    if (!refused) {
      try {
        return await work(kv);
      } catch {
        refused = true;
      }
    }
    return work(fallback);
  };
  return {
    async list(guideId) {
      const out: DraftInfo[] = [];
      for (const key of await use((each) => each.keys())) {
        const value = await use((each) => each.get(key));
        if (isKept(value) && value.info.guideId === guideId) out.push(value.info);
      }
      return out.sort((a, b) => (a.savedAt < b.savedAt ? 1 : a.savedAt > b.savedAt ? -1 : a.id.localeCompare(b.id)));
    },
    async read(id) {
      const value = await use((each) => each.get(id));
      return isKept(value) ? value.draft : null;
    },
    async write(draft, fromRev, info) {
      const had = await use((each) => each.get(draft.id));
      // Another tab or window wrote this draft after this copy was loaded: its work is not written over.
      if (isKept(had) && fromRev !== null && had.info.rev > fromRev) return { ok: false, why: 'newer-elsewhere' };
      const record: Kept = { info: { ...info, id: draft.id, rev: draft.rev }, draft };
      await use((each) => each.put(draft.id, record));
      return { ok: true, rev: draft.rev, kept: store() === kv ? 'browser' : 'memory' };
    },
    async remove(id) {
      await use((each) => each.delete(id));
    },
  };
}
