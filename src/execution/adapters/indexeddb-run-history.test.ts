import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Project, RunHistory, RunRecord } from '../../modeling';
import { IndexedDbRunHistory, estimateSize } from './indexeddb-run-history';
import { MAX_RUNS } from '../limits';

function stubProject(): Project {
  return {
    name: 'stub',
    entryDefId: 'def_main',
    definitions: {
      def_main: {
        id: 'def_main',
        kind: 'graph',
        name: 'main',
        origin: 'user',
        body: { nodes: [], edges: [] },
      },
    },
  };
}

function makeRun(id: string, startedAt: number, pinned = false): RunRecord {
  return {
    id,
    startedAt,
    durationMs: 7,
    status: 'ok',
    result: { preview: '42', value: 42 },
    events: [
      {
        type: 'node-start',
        seq: 0,
        t: 0,
        callPath: [],
        defId: 'def_main',
        nodeId: 'n_1',
      },
      { type: 'node-end', seq: 1, t: 1, callPath: [], defId: 'def_main', nodeId: 'n_1' },
    ],
    truncated: false,
    pinned,
    projectSnapshot: stubProject(),
    generatedFiles: [{ path: 'main.ts', content: '// generated\n' }],
    spans: { edgeSpans: {}, nodeSpans: {}, outPortPositions: {}, callPositions: {} },
  };
}

describe('IndexedDbRunHistory', () => {
  let history: RunHistory;

  beforeEach(() => {
    // Fresh database per test.
    globalThis.indexedDB = new IDBFactory() as unknown as typeof globalThis.indexedDB;
    history = new IndexedDbRunHistory();
  });

  it('lists saved runs newest first', async () => {
    await history.save(makeRun('r_b', 200));
    await history.save(makeRun('r_a', 100));
    await history.save(makeRun('r_c', 300));

    const summaries = await history.list();
    expect(summaries.map((s) => s.id)).toEqual(['r_c', 'r_b', 'r_a']);
    expect(summaries[0]).toMatchObject({
      startedAt: 300,
      durationMs: 7,
      status: 'ok',
      resultPreview: '42',
      pinned: false,
      eventCount: 2,
    });
  });

  it('evicts oldest unpinned runs beyond the cap, keeping pins', async () => {
    for (let i = 1; i <= 25; i++) {
      // r_01 and r_02 are the oldest and pinned.
      await history.save(makeRun(`r_${String(i).padStart(2, '0')}`, i * 10, i <= 2));
    }

    const summaries = await history.list();
    const ids = summaries.map((s) => s.id);

    expect(summaries.length).toBeLessThanOrEqual(22);
    expect(ids).toContain('r_01');
    expect(ids).toContain('r_02');
    // Newest run always survives; the oldest unpinned runs were evicted.
    expect(ids).toContain('r_25');
    expect(ids).not.toContain('r_03');
    // Every surviving run beyond the cap must be pinned.
    const unpinned = summaries.filter((s) => !s.pinned);
    expect(unpinned.length).toBeLessThanOrEqual(MAX_RUNS);
  });

  it('round-trips a full RunRecord through get', async () => {
    const run = makeRun('r_full', 123);
    await history.save(run);

    const loaded = await history.get('r_full');
    expect(loaded).toEqual(run);
    expect(await history.get('r_missing')).toBeUndefined();
  });

  it('setPinned updates the stored record', async () => {
    await history.save(makeRun('r_pin', 100));

    await history.setPinned('r_pin', true);
    expect((await history.get('r_pin'))?.pinned).toBe(true);
    expect((await history.list())[0]?.pinned).toBe(true);

    await history.setPinned('r_pin', false);
    expect((await history.get('r_pin'))?.pinned).toBe(false);

    // No-op for unknown ids.
    await expect(history.setPinned('r_missing', true)).resolves.toBeUndefined();
  });

  it('remove deletes a run', async () => {
    await history.save(makeRun('r_keep', 100));
    await history.save(makeRun('r_drop', 200));

    await history.remove('r_drop');

    expect(await history.get('r_drop')).toBeUndefined();
    expect((await history.list()).map((s) => s.id)).toEqual(['r_keep']);

    // Removing a missing id resolves quietly.
    await expect(history.remove('r_missing')).resolves.toBeUndefined();
  });
});

describe('estimateSize', () => {
  it('returns the rough JSON length of a run', () => {
    const run = makeRun('r_size', 100);
    expect(estimateSize(run)).toBe(JSON.stringify(run).length);
    expect(estimateSize(run)).toBeGreaterThan(100);
  });
});
