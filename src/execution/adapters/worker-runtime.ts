/**
 * `WorkerRuntime` — sandboxed execution of the instrumented codegen bundle in a
 * dedicated module Worker. Implements `Runtime` from modeling/contracts.
 *
 * Main-thread side: transpiles the TS bundle to ES2022 JS, spins a fresh
 * worker per run (termination safety beats warm-start), forwards event
 * batches to `opts.onEvent`, enforces the timeout by terminating the worker,
 * and resolves `done` with a `RunOutcome` — never rejects.
 */

import ts from 'typescript';
import type { ExecuteOptions, RunHandle, RunOutcome, Runtime } from '../../modeling';
import type { RunMessage, WorkerMessage } from './worker-protocol';
import { DEFAULT_MAX_EVENTS, DEFAULT_TIMEOUT_MS } from '../limits';

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function transpileBundle(bundleTs: string): string {
  return ts.transpileModule(bundleTs, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
    },
  }).outputText;
}

/** One run: owns the worker, the timer and the outcome promise. */
class RunSession {
  readonly done: Promise<RunOutcome>;
  private resolveDone!: (outcome: RunOutcome) => void;
  private settled = false;
  private truncated = false;
  private worker: Worker | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private readonly startedAt = performance.now();
  private readonly timeoutMs: number;
  private readonly maxEvents: number;

  constructor(private readonly opts: ExecuteOptions) {
    this.timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.maxEvents = opts.maxEvents ?? DEFAULT_MAX_EVENTS;
    this.done = new Promise<RunOutcome>((resolve) => {
      this.resolveDone = resolve;
    });
  }

  handle(): RunHandle {
    return { cancel: () => this.cancel(), done: this.done };
  }

  private elapsed(): number {
    return performance.now() - this.startedAt;
  }

  private finish(outcome: RunOutcome): void {
    if (this.settled) return;
    this.settled = true;
    if (this.timer !== undefined) clearTimeout(this.timer);
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    this.resolveDone(outcome);
  }

  private cancel(): void {
    this.finish({
      status: 'cancelled',
      durationMs: this.elapsed(),
      truncated: this.truncated,
    });
  }

  private failNow(error: string): RunHandle {
    // Resolve asynchronously so callers can attach handlers first.
    queueMicrotask(() =>
      this.finish({
        status: 'error',
        error,
        durationMs: this.elapsed(),
        truncated: this.truncated,
      }),
    );
    return this.handle();
  }

  private onMessage(msg: WorkerMessage | undefined): void {
    if (!msg || this.settled) return;
    switch (msg.type) {
      case 'events':
        this.truncated = this.truncated || msg.truncated;
        try {
          this.opts.onEvent(msg.events);
        } catch {
          // A faulty listener must not kill the run.
        }
        break;
      case 'done':
        this.finish({
          status: 'ok',
          result: msg.result,
          durationMs: msg.durationMs,
          truncated: this.truncated || msg.truncated,
        });
        break;
      case 'error':
        this.finish({
          status: 'error',
          error: msg.error,
          durationMs: msg.durationMs,
          truncated: this.truncated || msg.truncated,
        });
        break;
    }
  }

  start(): RunHandle {
    let js: string;
    try {
      js = transpileBundle(this.opts.bundleTs);
    } catch (err) {
      return this.failNow(errorText(err));
    }

    let worker: Worker;
    try {
      worker = new Worker(new URL('./worker-entry.ts', import.meta.url), {
        type: 'module',
      });
    } catch (err) {
      return this.failNow(errorText(err));
    }
    this.worker = worker;

    worker.onmessage = (e: MessageEvent<WorkerMessage>) => this.onMessage(e.data);
    worker.onerror = (e: ErrorEvent) => {
      this.finish({
        status: 'error',
        error: e.message || 'Worker failed',
        durationMs: this.elapsed(),
        truncated: this.truncated,
      });
    };

    const runMessage: RunMessage = {
      type: 'run',
      js,
      entryIsAsync: this.opts.entryIsAsync,
      maxEvents: this.maxEvents,
      timeoutMs: this.timeoutMs,
    };
    worker.postMessage(runMessage);

    this.timer = setTimeout(() => {
      this.finish({
        status: 'timeout',
        error: `Timed out after ${this.timeoutMs}ms`,
        durationMs: this.elapsed(),
        truncated: this.truncated,
      });
    }, this.timeoutMs);

    return this.handle();
  }
}

/** The `Runtime` adapter. It runs each program in a fresh Web Worker. */
export class WorkerRuntime implements Runtime {
  execute(opts: ExecuteOptions): RunHandle {
    return new RunSession(opts).start();
  }
}
