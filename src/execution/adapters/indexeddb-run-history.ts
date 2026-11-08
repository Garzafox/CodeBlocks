/**
 * `IndexedDbRunHistory` — implements `RunHistory` from modeling/contracts on top of vanilla
 * IndexedDB (DB `codeblocks`, store `runs` keyed by `id`, index on
 * `startedAt`). No external deps; small promisified helpers over the event
 * API. `save` evicts the oldest UNPINNED runs once the store holds more than
 * `MAX_RUNS` records (counted after insert).
 */

import {
  adapterFail,
  ok,
  type Err,
  type Result,
  type RunHistory,
  type RunRecord,
  type RunSummary,
  type StorageError,
  causeText,
} from '../../modeling';
import { parseRunRecord, parseRunSummary } from '../../schemas';
import { MAX_RUNS } from '../limits';

const DB_NAME = 'codeblocks';
const DB_VERSION = 1;
const STORE = 'runs';
const STARTED_AT_INDEX = 'startedAt';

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

// --- error mapping ----------------------------------------------------------

function storageFailure(cause: unknown): Err<StorageError> {
  const name = cause instanceof Error ? cause.name : '';
  if (name === 'QuotaExceededError') {
    return adapterFail('quota-exceeded', causeText(cause), cause);
  }
  // `indexedDB` is missing in some private modes and in old browsers.
  if (name === 'ReferenceError' || name === 'SecurityError') {
    return adapterFail('unavailable', causeText(cause), cause);
  }
  return adapterFail('failed', causeText(cause), cause);
}

/** Runs an operation. A thrown or rejected error becomes a storage error. */
async function guard<T>(operation: () => Promise<T>): Promise<Result<T, StorageError>> {
  if (typeof indexedDB === 'undefined' || !indexedDB) {
    return adapterFail('unavailable', 'IndexedDB is not available.');
  }
  try {
    return ok(await operation());
  } catch (cause) {
    return storageFailure(cause);
  }
}

// --- adapter ----------------------------------------------------------------

/** The `RunHistory` adapter. It uses IndexedDB. */
export class IndexedDbRunHistory implements RunHistory {
  private dbPromise: Promise<IDBDatabase> | null = null;

  private db(): Promise<IDBDatabase> {
    return (this.dbPromise ??= openDb());
  }

  save(run: RunRecord): Promise<Result<void, StorageError>> {
    return guard(async () => {
      const tx = (await this.db()).transaction(STORE, 'readwrite');
      const store = tx.objectStore(STORE);
      store.put(run);
      const total = await request(store.count());
      const excess = total - MAX_RUNS;
      if (excess > 0) await deleteOldestUnpinned(store, excess);
      await complete(tx);
    });
  }

  /** A damaged record does not appear in the list. The other runs still do. */
  list(): Promise<Result<RunSummary[], StorageError>> {
    return guard(async () => {
      const tx = (await this.db()).transaction(STORE, 'readonly');
      const stored: unknown[] = await request(
        tx.objectStore(STORE).index(STARTED_AT_INDEX).getAll(),
      );
      // The index yields ascending startedAt; newest first for the UI.
      stored.reverse();
      return stored.flatMap((entry) => {
        const summary = parseRunSummary(entry);
        return summary.ok ? [summary.value] : [];
      });
    });
  }

  /** The data in IndexedDB is not trusted: a schema checks the record. */
  async get(id: string): Promise<Result<RunRecord | undefined, StorageError>> {
    const stored = await guard(async () => {
      const tx = (await this.db()).transaction(STORE, 'readonly');
      return (await request(tx.objectStore(STORE).get(id))) as unknown;
    });
    if (!stored.ok || stored.value === undefined)
      return stored as Result<undefined, StorageError>;
    const run = parseRunRecord(stored.value);
    return run.ok
      ? ok(run.value)
      : adapterFail('invalid-record', `The stored run is damaged: ${run.error.message}`);
  }

  setPinned(id: string, pinned: boolean): Promise<Result<void, StorageError>> {
    return guard(async () => {
      const tx = (await this.db()).transaction(STORE, 'readwrite');
      const store = tx.objectStore(STORE);
      const run = (await request(store.get(id))) as RunRecord | undefined;
      if (run) {
        run.pinned = pinned;
        store.put(run);
      }
      await complete(tx);
    });
  }

  remove(id: string): Promise<Result<void, StorageError>> {
    return guard(async () => {
      const tx = (await this.db()).transaction(STORE, 'readwrite');
      tx.objectStore(STORE).delete(id);
      await complete(tx);
    });
  }
}
