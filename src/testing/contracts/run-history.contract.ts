/**
 * The contract test of `RunHistory`. The real adapter and the fake must both pass it.
 */

import { describe, expect, it } from 'vitest';
import type { RunHistory } from '../../modeling';
import { MAX_RUNS } from '../../execution';
import { makeRun } from '../builders';

export function runHistoryContract(
  name: string,
  create: () => RunHistory | Promise<RunHistory>,
): void {
  describe(`${name} follows the RunHistory contract`, () => {
    it('lists saved runs newest first', async () => {
      const history = await create();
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
      const history = await create();
      for (let i = 1; i <= 25; i++) {
        // r_01 and r_02 are the oldest and pinned.
        await history.save(makeRun(`r_${String(i).padStart(2, '0')}`, i * 10, i <= 2));
      }

      const summaries = await history.list();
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
      await history.save(run);

      expect(await history.get('r_full')).toEqual(run);
      expect(await history.get('r_missing')).toBeUndefined();
    });

    it('does not share the saved record with the caller', async () => {
      const history = await create();
      const run = makeRun('r_copy', 123);
      await history.save(run);
      run.pinned = true;

      expect((await history.get('r_copy'))?.pinned).toBe(false);
    });

    it('setPinned updates the stored record', async () => {
      const history = await create();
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
      const history = await create();
      await history.save(makeRun('r_keep', 100));
      await history.save(makeRun('r_drop', 200));

      await history.remove('r_drop');

      expect(await history.get('r_drop')).toBeUndefined();
      expect((await history.list()).map((s) => s.id)).toEqual(['r_keep']);

      // Removing a missing id resolves quietly.
      await expect(history.remove('r_missing')).resolves.toBeUndefined();
    });
  });
}
