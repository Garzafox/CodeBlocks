/**
 * The contract test of `RunHistory`. The real adapter and the fake must both pass it.
 */

import { describe, expect, it } from 'vitest';
import type { RunHistory } from '../../modeling';
import { MAX_RUNS } from '../../execution';
import { makeRun, must } from '../builders';

export function runHistoryContract(
  name: string,
  create: () => RunHistory | Promise<RunHistory>,
): void {
  describe(`${name} follows the RunHistory contract`, () => {
    it('lists saved runs newest first', async () => {
      const history = await create();
      must(await history.save(makeRun('r_b', 200)));
      must(await history.save(makeRun('r_a', 100)));
      must(await history.save(makeRun('r_c', 300)));

      const summaries = must(await history.list());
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
      const history = await create();
      for (let i = 1; i <= 25; i++) {
        // r_01 and r_02 are the oldest and pinned.
        must(
          await history.save(makeRun(`r_${String(i).padStart(2, '0')}`, i * 10, i <= 2)),
        );
      }

      const summaries = must(await history.list());
      const ids = summaries.map((s) => s.id);

      expect(summaries.length).toBeLessThanOrEqual(MAX_RUNS + 2);
      expect(ids).toContain('r_01');
      expect(ids).toContain('r_02');
      // Newest run always survives; the oldest unpinned runs were evicted.
      expect(ids).toContain('r_25');
      expect(ids).not.toContain('r_03');
      const unpinned = summaries.filter((s) => !s.pinned);
      expect(unpinned.length).toBeLessThanOrEqual(MAX_RUNS);
    });

    it('round-trips a full RunRecord through get', async () => {
      const history = await create();
      const run = makeRun('r_full', 123);
      must(await history.save(run));

      expect(must(await history.get('r_full'))).toEqual(run);
      expect(must(await history.get('r_missing'))).toBeUndefined();
    });

    it('does not share the saved record with the caller', async () => {
      const history = await create();
      const run = makeRun('r_copy', 123);
      must(await history.save(run));
      run.pinned = true;

      expect(must(await history.get('r_copy'))?.pinned).toBe(false);
    });

    it('setPinned updates the stored record', async () => {
      const history = await create();
      must(await history.save(makeRun('r_pin', 100)));

      must(await history.setPinned('r_pin', true));
      expect(must(await history.get('r_pin'))?.pinned).toBe(true);
      expect(must(await history.list())[0]?.pinned).toBe(true);

      must(await history.setPinned('r_pin', false));
      expect(must(await history.get('r_pin'))?.pinned).toBe(false);

      // No-op for unknown ids.
      expect((await history.setPinned('r_missing', true)).ok).toBe(true);
    });

    it('remove deletes a run', async () => {
      const history = await create();
      must(await history.save(makeRun('r_keep', 100)));
      must(await history.save(makeRun('r_drop', 200)));

      must(await history.remove('r_drop'));

      expect(must(await history.get('r_drop'))).toBeUndefined();
      expect(must(await history.list()).map((s) => s.id)).toEqual(['r_keep']);

      // Removing a missing id resolves quietly.
      expect((await history.remove('r_missing')).ok).toBe(true);
    });
  });
}
