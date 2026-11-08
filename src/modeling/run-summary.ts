/**
 * The summary of a run record. The history adapters, the fakes and the Editor share it.
 */

import type { RunRecord, RunSummary } from './contracts';

/** The fields of a run record that a summary reads. */
export type RunSummarySource = Pick<
  RunRecord,
  'id' | 'startedAt' | 'durationMs' | 'status' | 'error' | 'pinned'
> & { result?: { preview: string }; events: readonly unknown[] };

export function summarizeRun(run: RunSummarySource): RunSummary {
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
