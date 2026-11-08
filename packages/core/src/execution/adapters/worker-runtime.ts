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
import {
  adapterFail,
  causeText,
  ok,
  type ExecuteOptions,
  type Result,
  type RunHandle,
  type RunOutcome,
  type Runtime,
  type RuntimeError,
  type TraceEvent,
} from '../../modeling';
import type { RunMessage } from './worker-protocol';
import { parseWorkerMessage } from './worker-schema';
import { DEFAULT_MAX_EVENTS, DEFAULT_TIMEOUT_MS } from '../limits';
import { clampTimeout } from '../sandbox-policy';

/** The worker may send a few more events than `maxEvents` (for example the error event). */
const EVENT_HEADROOM = 100;

/** The part of a `Worker` that the runtime uses. A test can give a fake one. */
export interface WorkerLike {
  onmessage: ((event: { data: unknown }) => void) | null;
  onmessageerror: (() => void) | null;
  onerror: ((event: { message?: string }) => void) | null;
  postMessage(message: RunMessage): void;
  terminate(): void;
}

/** Starts a real Web Worker. Vite bundles `worker-entry.ts` as a separate file. */
function startWebWorker(): WorkerLike {
  const worker = new Worker(new URL('./worker-entry.ts', import.meta.url), {
    type: 'module',
  });
  const like: WorkerLike = {
    onmessage: null,
    onmessageerror: null,
    onerror: null,
    postMessage: (message) => worker.postMessage(message),
    terminate: () => worker.terminate(),
  };
  worker.onmessage = (event) => like.onmessage?.(event);
  worker.onmessageerror = () => like.onmessageerror?.();
  worker.onerror = (event) => like.onerror?.(event);
  return like;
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
  private worker: WorkerLike | null = null;
  private receivedEvents = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private readonly startedAt = performance.now();
  private readonly timeoutMs: number;
  private readonly maxEvents: number;

  constructor(
    private readonly opts: ExecuteOptions,
    private readonly createWorker: () => WorkerLike,
  ) {
    this.timeoutMs = clampTimeout(
      opts.timeoutMs ?? DEFAULT_TIMEOUT_MS,
      DEFAULT_TIMEOUT_MS,
    );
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

  /** Ends the run with the status `error`. */
  private fail(error: string): void {
    this.finish({
      status: 'error',
      error,
      durationMs: this.elapsed(),
      truncated: this.truncated,
    });
  }

  /** Passes the events to the listener. The main thread keeps its own cap on their number. */
  private forwardEvents(events: TraceEvent[]): void {
    const room = Math.max(0, this.maxEvents + EVENT_HEADROOM - this.receivedEvents);
    const accepted = events.slice(0, room);
    this.receivedEvents += accepted.length;
    if (accepted.length < events.length) this.truncated = true;
    if (accepted.length === 0) return;
    try {
      this.opts.onEvent(accepted);
    } catch {
      // A faulty listener must not kill the run.
    }
  }

  private onMessage(raw: unknown): void {
    if (this.settled) return;
    const parsed = parseWorkerMessage(raw);
    if (!parsed.ok) {
      this.fail(`The worker sent a message that is not valid: ${parsed.error.message}`);
      return;
    }
    const msg = parsed.value;
    switch (msg.type) {
      case 'events':
        this.truncated = this.truncated || msg.truncated;
        this.forwardEvents(msg.events);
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

  start(): Result<RunHandle, RuntimeError> {
    let js: string;
    try {
      js = transpileBundle(this.opts.bundleTs);
    } catch (cause) {
      return adapterFail('transpile-failed', causeText(cause), cause);
    }

    let worker: WorkerLike;
    try {
      worker = this.createWorker();
    } catch (cause) {
      return adapterFail('worker-failed', causeText(cause), cause);
    }
    this.worker = worker;

    worker.onmessage = (e) => this.onMessage(e.data);
    worker.onmessageerror = () =>
      this.fail('The worker sent a message that cannot be read.');
    worker.onerror = (e) => {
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

    return ok(this.handle());
  }
}

/** The `Runtime` adapter. It runs each program in a fresh Web Worker. */
export class WorkerRuntime implements Runtime {
  /** A test can give a function that makes a fake worker. */
  constructor(private readonly createWorker: () => WorkerLike = startWebWorker) {}

  execute(opts: ExecuteOptions): Result<RunHandle, RuntimeError> {
    return new RunSession(opts, this.createWorker).start();
  }
}
