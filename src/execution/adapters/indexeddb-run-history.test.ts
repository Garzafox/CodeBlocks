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
