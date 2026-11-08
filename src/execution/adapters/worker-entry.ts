/**
 * Worker entry — a thin shell over the pure modules. Receives the transpiled
 * JS bundle, installs console capture, builds the program with the
 * AsyncFunction constructor (one code path for sync and async entries —
 * awaiting a non-promise is harmless), runs it with the trace runtime as
 * `__t`, and posts `done`/`error`. Timeout enforcement lives on the main
 * thread (it terminates this worker); each run gets a fresh worker.
 *
 * Before the code of the user runs, the Worker keeps the few functions it needs,
 * removes the dangerous globals, and replaces `fetch` with a guarded one (ADR 0007).
 */

import { isStackOverflow, RECURSION_HELP, TraceRuntime } from '../runtime/trace-runtime';
import { snapshotValue } from '../runtime/snapshot';
import { BLOCKED_WORKER_GLOBALS, removeGlobals } from '../sandbox-policy';
import { guardedFetch } from './guarded-fetch';
import type { RunMessage, WorkerMessage } from './worker-protocol';

const ctx = globalThis as unknown as {
  addEventListener(type: 'message', listener: (e: MessageEvent) => void): void;
};

// Keep these before `lockDown` removes them from the global scope.
const realPostMessage = globalThis.postMessage.bind(globalThis) as unknown as (
  message: WorkerMessage,
) => void;
const realFetch = globalThis.fetch.bind(globalThis);

/** Only this module can send messages to the main thread. */
const post = (message: WorkerMessage): void => realPostMessage(message);

/** Removes what the code of the user must not reach. Runs once, before that code. */
function lockDown(): void {
  removeGlobals(globalThis, BLOCKED_WORKER_GLOBALS);
  Object.defineProperty(globalThis, 'fetch', {
    value: guardedFetch(realFetch),
    writable: false,
    configurable: false,
  });
}

const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor as new (
  ...args: string[]
) => (__t: unknown) => Promise<unknown>;

let running = false;

ctx.addEventListener('message', (e: MessageEvent) => {
  const msg = e.data as RunMessage | undefined;
  if (!msg || msg.type !== 'run' || running) return;
  running = true;
  void run(msg);
});

async function run(msg: RunMessage): Promise<void> {
  const startedAt = performance.now();
  const trace: TraceRuntime = new TraceRuntime({
    maxEvents: msg.maxEvents,
    flush: (events) => post({ type: 'events', events, truncated: trace.truncated }),
  });
  lockDown();
  installConsoleCapture(trace);
  try {
    const program = new AsyncFunction(
      '__t',
      '"use strict";' + msg.js + '\nreturn main();',
    );
    const result: unknown = await program(trace);
    trace.flushNow();
    post({
      type: 'done',
      result: snapshotValue(result),
      durationMs: performance.now() - startedAt,
      truncated: trace.truncated,
    });
  } catch (err) {
    const message = describeError(err);
    trace.error(message);
    trace.flushNow();
    post({
      type: 'error',
      error: message,
      durationMs: performance.now() - startedAt,
      truncated: trace.truncated,
    });
  }
}

/** A raw "Maximum call stack size exceeded" tells the user nothing about
 * their graph. The depth guard catches most runaway recursion first, but a
 * body with enough locals per level can exhaust the real stack before it —
 * so give both endings the same advice. */
function describeError(err: unknown): string {
  if (isStackOverflow(err)) return `Call stack exhausted — ${RECURSION_HELP}.`;
  return err instanceof Error ? err.message : String(err);
}

/** Override console.log/warn/error to emit `log` trace events (installed
 * before any user code runs). Also forwards to the original for devtools. */
function installConsoleCapture(trace: TraceRuntime): void {
  const original = {
    log: console.log.bind(console),
    warn: console.warn.bind(console),
    error: console.error.bind(console),
  };
  (['log', 'warn', 'error'] as const).forEach((level) => {
    console[level] = (...args: unknown[]) => {
      trace.log(level, args);
      original[level](...args);
    };
  });
}
