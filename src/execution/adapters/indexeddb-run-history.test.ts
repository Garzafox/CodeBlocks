import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { runHistoryContract } from '../../testing/contracts/run-history.contract';
import { makeRun } from '../../testing/builders';
import { IndexedDbRunHistory, estimateSize } from './indexeddb-run-history';

// `fake-indexeddb` is the real technology for this adapter test.
function freshHistory(): IndexedDbRunHistory {
  globalThis.indexedDB = new IDBFactory() as unknown as typeof globalThis.indexedDB;
  return new IndexedDbRunHistory();
}

runHistoryContract('IndexedDbRunHistory', freshHistory);

describe('estimateSize', () => {
  it('returns the rough JSON length of a run', () => {
    const run = makeRun('r_size', 100);
    expect(estimateSize(run)).toBe(JSON.stringify(run).length);
    expect(estimateSize(run)).toBeGreaterThan(100);
  });
});

describe('IndexedDbRunHistory errors', () => {
  it('returns unavailable when the browser has no IndexedDB', async () => {
    globalThis.indexedDB = undefined as unknown as typeof globalThis.indexedDB;
    const result = await new IndexedDbRunHistory().list();
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.kind).toBe('unavailable');
  });

  it('returns quota-exceeded when the browser has no space', async () => {
    globalThis.indexedDB = failingOpen(new DOMException('full', 'QuotaExceededError'));
    const result = await new IndexedDbRunHistory().save(makeRun('r_full', 1));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.kind).toBe('quota-exceeded');
  });

  it('returns failed for another database error', async () => {
    globalThis.indexedDB = failingOpen(new Error('disk error'));
    const result = await new IndexedDbRunHistory().get('r_1');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.kind).toBe('failed');
  });
});

/** An IndexedDB stand-in whose `open` request fails with `error`. */
function failingOpen(error: unknown): typeof globalThis.indexedDB {
  return {
    open: () => {
      const request: { error?: unknown; onerror?: () => void } = {};
      queueMicrotask(() => {
        request.error = error;
        request.onerror?.();
      });
      return request;
    },
  } as unknown as typeof globalThis.indexedDB;
}

describe('IndexedDbRunHistory with damaged records', () => {
  /** Writes a record straight into the database, as a damaged browser store would. */
  async function putRaw(record: unknown): Promise<void> {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open('codeblocks', 1);
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    const tx = db.transaction('runs', 'readwrite');
    tx.objectStore('runs').put(record);
    await new Promise<void>((resolve) => {
      tx.oncomplete = () => resolve();
    });
  }

  it('returns invalid-record from get and skips the record in the list', async () => {
    const history = freshHistory();
    expect((await history.save(makeRun('r_good', 100))).ok).toBe(true);
    await putRaw({ id: 'r_bad', startedAt: 200, status: 'ok' });
    await putRaw({ ...makeRun('r_events', 300), events: [{ type: 'unknown' }] });

    const got = await history.get('r_bad');
    expect(got.ok).toBe(false);
    if (!got.ok) expect(got.error.kind).toBe('invalid-record');

    // The list reads only the summary fields, so it skips the first record only.
    const listed = await history.list();
    expect(listed.ok && listed.value.map((s) => s.id)).toEqual(['r_events', 'r_good']);

    const events = await history.get('r_events');
    expect(events.ok).toBe(false);
    if (!events.ok) expect(events.error.message).toContain('damaged');
  });
});
