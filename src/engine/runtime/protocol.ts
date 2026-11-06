/**
 * postMessage protocol between the runtime main-thread side (`index.ts`) and
 * the worker (`worker.ts`). Types only.
 */

import type { TraceEvent, ValueSnapshot } from '../../core/contracts';

/** Main → worker. */
export interface RunMessage {
  type: 'run';
  /** Transpiled ES2022 JS bundle (no imports/exports; declares `main`). */
  js: string;
  entryIsAsync: boolean;
  maxEvents: number;
  /** Informational — the authoritative timeout lives on the main thread. */
  timeoutMs: number;
}

/** Worker → main. */
export type WorkerMessage =
  | { type: 'events'; events: TraceEvent[]; truncated: boolean }
  | { type: 'done'; result: ValueSnapshot; durationMs: number; truncated: boolean }
  | { type: 'error'; error: string; durationMs: number; truncated: boolean };
