/**
 * `InMemoryRunHistory` — a fake `RunHistory` that keeps the runs in memory.
 * It follows the same contract as `IndexedDbRunHistory` (see the contract test).
 */

import type { RunHistory, RunRecord, RunSummary } from '../../modeling';
import { MAX_RUNS } from '../../execution';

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

export class InMemoryRunHistory implements RunHistory {
  private readonly runs = new Map<string, RunRecord>();

  async save(run: RunRecord): Promise<void> {
    this.runs.set(run.id, structuredClone(run));
    const unpinned = [...this.runs.values()]
      .filter((r) => !r.pinned)
      .sort((a, b) => a.startedAt - b.startedAt);
    for (const old of unpinned.slice(0, Math.max(0, unpinned.length - MAX_RUNS))) {
      this.runs.delete(old.id);
    }
  }

  async list(): Promise<RunSummary[]> {
    return [...this.runs.values()]
      .sort((a, b) => b.startedAt - a.startedAt)
      .map(toSummary);
  }

  async get(id: string): Promise<RunRecord | undefined> {
    const run = this.runs.get(id);
    return run ? structuredClone(run) : undefined;
  }

  async setPinned(id: string, pinned: boolean): Promise<void> {
    const run = this.runs.get(id);
    if (run) run.pinned = pinned;
  }

  async remove(id: string): Promise<void> {
    this.runs.delete(id);
  }
}
