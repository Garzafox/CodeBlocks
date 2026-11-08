/**
 * `RunArchive` stores the runs of the Editor. It uses the `RunHistory` port.
 *
 * When the history cannot save a run, the archive keeps the run in memory.
 * The user can still see it, replay it and delete it. The run is lost when
 * the user closes the tab. The run is not in the history (see `spec/run.qnt`:
 * the actions `saveFails` and `discardKept`).
 */

import {
  ok,
  summarizeRun,
  type Result,
  type RunHistory,
  type RunRecord,
  type RunSummary,
  type StorageError,
} from '@codeblocks/core/modeling';

export class RunArchive {
  private readonly kept = new Map<string, RunRecord>();

  constructor(private readonly history: RunHistory) {}

  /** The result is `err` when the history failed. The run stays in memory then. */
  async save(run: RunRecord): Promise<Result<void, StorageError>> {
    const saved = await this.history.save(run);
    if (!saved.ok) this.kept.set(run.id, run);
    return saved;
  }

  /** The kept runs and the saved runs, newest first. `error` is set when the history failed. */
  async list(): Promise<{ summaries: RunSummary[]; error: StorageError | null }> {
    const listed = await this.history.list();
    const unsaved = [...this.kept.values()].map((run) => ({
      ...summarizeRun(run),
      unsaved: true,
    }));
    const stored = listed.ok ? listed.value : [];
    const summaries = [...unsaved, ...stored].sort((a, b) => b.startedAt - a.startedAt);
    return { summaries, error: listed.ok ? null : listed.error };
  }

  async get(id: string): Promise<Result<RunRecord | undefined, StorageError>> {
    const kept = this.kept.get(id);
    return kept ? ok(kept) : this.history.get(id);
  }

  async setPinned(id: string, pinned: boolean): Promise<Result<void, StorageError>> {
    const kept = this.kept.get(id);
    if (!kept) return this.history.setPinned(id, pinned);
    kept.pinned = pinned;
    return ok(undefined);
  }

  async remove(id: string): Promise<Result<void, StorageError>> {
    if (this.kept.delete(id)) return ok(undefined);
    return this.history.remove(id);
  }
}
