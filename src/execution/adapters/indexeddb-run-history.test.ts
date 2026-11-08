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
