/**
 * The summary of a run record. The history adapters, the fakes and the Editor share it.
 */

import type { RunRecord, RunSummary } from './contracts';

export function summarizeRun(run: RunRecord): RunSummary {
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
