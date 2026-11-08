/**
 * `InMemoryRunHistory` — a fake `RunHistory` that keeps the runs in memory.
 * It follows the same contract as `IndexedDbRunHistory` (see the contract test).
 * A test can set `failWith` to make each call return that error.
 */

import {
  err,
  ok,
  type Result,
  type RunHistory,
  type RunRecord,
  type RunSummary,
  summarizeRun,
  type StorageError,
} from '../../modeling';
import { MAX_RUNS } from '../../execution';

export class InMemoryRunHistory implements RunHistory {
  private readonly runs = new Map<string, RunRecord>();
  /** When set, each call returns this error and changes nothing. */
  failWith: StorageError | null = null;

  /** Runs through `fail`, so a test sees one place for the error. */
  private guard<T>(operation: () => T): Promise<Result<T, StorageError>> {
    return Promise.resolve(this.failWith ? err(this.failWith) : ok(operation()));
  }

  save(run: RunRecord): Promise<Result<void, StorageError>> {
    return this.guard(() => {
      this.runs.set(run.id, structuredClone(run));
      const unpinned = [...this.runs.values()]
        .filter((r) => !r.pinned)
        .sort((a, b) => a.startedAt - b.startedAt);
      for (const old of unpinned.slice(0, Math.max(0, unpinned.length - MAX_RUNS))) {
        this.runs.delete(old.id);
      }
    });
  }

  list(): Promise<Result<RunSummary[], StorageError>> {
    return this.guard(() =>
      [...this.runs.values()].sort((a, b) => b.startedAt - a.startedAt).map(summarizeRun),
    );
  }

  get(id: string): Promise<Result<RunRecord | undefined, StorageError>> {
    return this.guard(() => {
      const run = this.runs.get(id);
      return run ? structuredClone(run) : undefined;
    });
  }

  setPinned(id: string, pinned: boolean): Promise<Result<void, StorageError>> {
    return this.guard(() => {
      const run = this.runs.get(id);
      if (run) run.pinned = pinned;
    });
  }

  remove(id: string): Promise<Result<void, StorageError>> {
    return this.guard(() => {
      this.runs.delete(id);
    });
  }
}
