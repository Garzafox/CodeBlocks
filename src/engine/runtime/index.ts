/**
 * Runtime — sandboxed execution of the instrumented codegen bundle in a
 * dedicated module Worker. Implements `Runtime` from core/contracts.
 *
 * Main-thread side: transpiles the TS bundle to ES2022 JS, spins a fresh
 * worker per run (termination safety beats warm-start), forwards event
 * batches to `opts.onEvent`, enforces the timeout by terminating the worker,
 * and resolves `done` with a `RunOutcome` — never rejects.
 */

import ts from 'typescript';
import type {
  ExecuteOptions,
  RunHandle,
  RunOutcome,
  Runtime,
} from '../../core/contracts';
import type { RunMessage, WorkerMessage } from './protocol';

const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_MAX_EVENTS = 10_000;

export function execute(opts: ExecuteOptions): RunHandle {
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxEvents = opts.maxEvents ?? DEFAULT_MAX_EVENTS;
  const startedAt = performance.now();

  let resolveDone!: (outcome: RunOutcome) => void;
  const done = new Promise<RunOutcome>((resolve) => {
    resolveDone = resolve;
  });

  let settled = false;
  let truncated = false;
  let worker: Worker | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const elapsed = (): number => performance.now() - startedAt;

  const finish = (outcome: RunOutcome): void => {
    if (settled) return;
    settled = true;
    if (timer !== undefined) clearTimeout(timer);
    if (worker) {
      worker.terminate();
      worker = null;
    }
    resolveDone(outcome);
  };

  const cancel = (): void => {
    finish({ status: 'cancelled', durationMs: elapsed(), truncated });
  };

  const failNow = (error: string): RunHandle => {
    // Resolve asynchronously so callers can attach handlers first.
    queueMicrotask(() =>
      finish({ status: 'error', error, durationMs: elapsed(), truncated }),
    );
    return { cancel, done };
  };

  let js: string;
  try {
    js = ts.transpileModule(opts.bundleTs, {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
      },
    }).outputText;
  } catch (err) {
    return failNow(err instanceof Error ? err.message : String(err));
  }

  try {
    worker = new Worker(new URL('./worker.ts', import.meta.url), {
      type: 'module',
    });
  } catch (err) {
    return failNow(err instanceof Error ? err.message : String(err));
  }

  worker.onmessage = (e: MessageEvent<WorkerMessage>) => {
    const msg = e.data;
    if (!msg || settled) return;
    switch (msg.type) {
      case 'events':
        truncated = truncated || msg.truncated;
        try {
          opts.onEvent(msg.events);
        } catch {
          // A faulty listener must not kill the run.
        }
        break;
      case 'done':
        finish({
          status: 'ok',
          result: msg.result,
          durationMs: msg.durationMs,
          truncated: truncated || msg.truncated,
        });
        break;
      case 'error':
        finish({
          status: 'error',
          error: msg.error,
          durationMs: msg.durationMs,
          truncated: truncated || msg.truncated,
        });
        break;
    }
  };

  worker.onerror = (e: ErrorEvent) => {
    finish({
      status: 'error',
      error: e.message || 'Worker failed',
      durationMs: elapsed(),
      truncated,
    });
  };

  const runMessage: RunMessage = {
    type: 'run',
    js,
    entryIsAsync: opts.entryIsAsync,
    maxEvents,
    timeoutMs,
  };
  worker.postMessage(runMessage);

  timer = setTimeout(() => {
    finish({
      status: 'timeout',
      error: `Timed out after ${timeoutMs}ms`,
      durationMs: elapsed(),
      truncated,
    });
  }, timeoutMs);

  return { cancel, done };
}

/** @public Contract entry point. The app calls `execute` directly. */
export const runtime: Runtime = { execute };
