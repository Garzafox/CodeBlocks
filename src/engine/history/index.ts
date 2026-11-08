/**
 * Run history — implements `RunHistory` from core/contracts on top of vanilla
 * IndexedDB (DB `codeblocks`, store `runs` keyed by `id`, index on
 * `startedAt`). No external deps; small promisified helpers over the event
 * API. `save` evicts the oldest UNPINNED runs once the store holds more than
 * `MAX_RUNS` records (counted after insert).
 */

import type { RunHistory, RunRecord, RunSummary } from '../../core/contracts';

const DB_NAME = 'codeblocks';
const DB_VERSION = 1;
const STORE = 'runs';
const STARTED_AT_INDEX = 'startedAt';
/** Cap on stored runs; pinned runs are never evicted (and may exceed it). */
export const MAX_RUNS = 20;

// --- promisified helpers ----------------------------------------------------

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
  });
}

function complete(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: 'id' });
        store.createIndex(STARTED_AT_INDEX, 'startedAt');
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB open failed'));
  });
}

// --- projections ------------------------------------------------------------

function toSummary(run: RunRecord): RunSummary {
  return {
    id: run.id,
    startedAt: run.startedAt,
    durationMs: run.durationMs,
    status: run.status,
    resultPreview: run.result?.preview,
    error: run.error,
    pinned: run.pinned,
    eventCount: run.events.length,
  };
}

/** Rough size of a stored run in bytes (JSON length). */
export function estimateSize(run: RunRecord): number {
  try {
    return JSON.stringify(run).length;
  } catch {
    // Snapshots are cycle-free by construction; if stringify still fails,
    // fall back to a crude per-event estimate.
    return run.events.length * 64;
  }
}

/** Walk oldest → newest by startedAt, deleting unpinned records until
 * `excess` are gone (or only pinned runs remain). */
function deleteOldestUnpinned(store: IDBObjectStore, excess: number): Promise<void> {
  let remaining = excess;
  return new Promise<void>((resolve, reject) => {
    const cursorReq = store.index(STARTED_AT_INDEX).openCursor();
    cursorReq.onerror = () =>
      reject(cursorReq.error ?? new Error('IndexedDB cursor failed'));
    cursorReq.onsuccess = () => {
      const cursor = cursorReq.result;
      if (!cursor || remaining <= 0) {
        resolve();
        return;
      }
      const record = cursor.value as RunRecord;
      if (!record.pinned) {
        cursor.delete();
        remaining -= 1;
      }
      cursor.continue();
    };
  });
}

// --- factory ----------------------------------------------------------------

export function createRunHistory(): RunHistory {
  let dbPromise: Promise<IDBDatabase> | null = null;
  const db = (): Promise<IDBDatabase> => (dbPromise ??= openDb());

  return {
    async save(run: RunRecord): Promise<void> {
      const tx = (await db()).transaction(STORE, 'readwrite');
      const store = tx.objectStore(STORE);
      store.put(run);
      const total = await request(store.count());
      const excess = total - MAX_RUNS;
      if (excess > 0) await deleteOldestUnpinned(store, excess);
      await complete(tx);
    },

    async list(): Promise<RunSummary[]> {
      const tx = (await db()).transaction(STORE, 'readonly');
      const runs = (await request(
        tx.objectStore(STORE).index(STARTED_AT_INDEX).getAll(),
      )) as RunRecord[];
      // The index yields ascending startedAt; newest first for the UI.
      runs.reverse();
      return runs.map(toSummary);
    },

    async get(id: string): Promise<RunRecord | undefined> {
      const tx = (await db()).transaction(STORE, 'readonly');
      return (await request(tx.objectStore(STORE).get(id))) as RunRecord | undefined;
    },

    async setPinned(id: string, pinned: boolean): Promise<void> {
      const tx = (await db()).transaction(STORE, 'readwrite');
      const store = tx.objectStore(STORE);
      const run = (await request(store.get(id))) as RunRecord | undefined;
      if (run) {
        run.pinned = pinned;
        store.put(run);
      }
      await complete(tx);
    },

    async remove(id: string): Promise<void> {
      const tx = (await db()).transaction(STORE, 'readwrite');
      tx.objectStore(STORE).delete(id);
      await complete(tx);
    },
  };
}
