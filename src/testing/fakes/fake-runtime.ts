/**
 * `FakeRuntime` — a fake `Runtime`. It runs no code.
 * A test sets the events and the outcome of the next run, or holds the run
 * open and ends it with `release`.
 */

import {
  err,
  ok,
  type ExecuteOptions,
  type Result,
  type RunHandle,
  type RunOutcome,
  type Runtime,
  type RuntimeError,
  type TraceEvent,
} from '../../modeling';

export const OK_OUTCOME: RunOutcome = {
  status: 'ok',
  result: { preview: '42', value: 42 },
  durationMs: 5,
  truncated: false,
};

export class FakeRuntime implements Runtime {
  /** The options of each `execute` call. */
  readonly calls: ExecuteOptions[] = [];
  /** The trace events that the next run sends before it ends. */
  events: TraceEvent[] = [];
  /** The outcome of the next run. */
  outcome: RunOutcome = OK_OUTCOME;
  /** When true, a run stays open until `release` or `cancel`. */
  hold = false;
  /** When set, `execute` returns this error and no run starts. */
  startError: RuntimeError | null = null;

  private pending: ((outcome: RunOutcome) => void) | null = null;

  execute(opts: ExecuteOptions): Result<RunHandle, RuntimeError> {
    this.calls.push(opts);
    if (this.startError) return err(this.startError);
    let settle!: (outcome: RunOutcome) => void;
    const done = new Promise<RunOutcome>((resolve) => {
      settle = resolve;
    });
    const events = this.events;
    const outcome = this.outcome;
    if (this.hold) {
      this.pending = settle;
    } else {
      queueMicrotask(() => {
        opts.onEvent(events);
        settle(outcome);
      });
    }
    return ok({
      done,
      cancel: () => settle({ status: 'cancelled', durationMs: 0, truncated: false }),
    });
  }

  /** Ends a held run. */
  release(outcome: RunOutcome = this.outcome): void {
    this.pending?.(outcome);
    this.pending = null;
  }
}
