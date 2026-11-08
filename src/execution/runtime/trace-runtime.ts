/**
 * Trace runtime — the pure implementation of `__t`, the TraceApi that the
 * instrumented bundle calls into. No worker/DOM dependencies: the clock and
 * the flush sink are injected, so the whole thing is unit-testable.
 *
 * Responsibilities:
 *  - frame stack (`enterDef`/`exitDef`) + `callPath` derivation (the ids of
 *    the call nodes traversed from the entry down to the current frame),
 *  - `seq` assignment and run-relative `t` timestamps,
 *  - event buffering, flushed every 16ms or 200 events (whichever first),
 *  - hard `maxEvents` cap: past it, stop recording but keep counting and
 *    keep the frame stack/value pass-through fully functional,
 *  - hard `maxDepth` cap: `enterDef` throws past it, turning runaway
 *    recursion into a readable error instead of a stack overflow.
 */

import {
  type DefinitionId,
  type NodeId,
  OUT_PORT,
  type TraceEvent,
  type ValueSnapshot,
} from '../../modeling';
import { snapshotValue } from './snapshot';

/** Call-depth ceiling. Each level of graph recursion costs several real JS
 * frames — the generated function, the library call, any lazy-branch thunk —
 * and how many depends on the graph, so this sits well under the engine's own
 * limit (measured at ~1050 levels for a fibonacci-shaped body in a worker)
 * rather than near it. It also bounds the frame stack, whose `path` arrays
 * cost O(depth²) in total. `isStackOverflow` covers the cases where a heavier
 * body exhausts the real stack first. */
const DEFAULT_MAX_DEPTH = 500;

/** Shared tail for both ways runaway recursion can end. */
export const RECURSION_HELP = 'check that every recursive path reaches a base case';

/** Did the JS engine run out of stack? Matched on the message rather than the
 * error class: V8 and JavaScriptCore throw a `RangeError` reading "Maximum
 * call stack size exceeded", while SpiderMonkey throws a Firefox-only
 * `InternalError` reading "too much recursion" — no shared subclass to test.
 * The depth guard's own error says "call depth", so it never matches here. */
export function isStackOverflow(err: unknown): boolean {
  return err instanceof Error && /call stack|too much recursion/i.test(err.message);
}

/** The exact API the instrumented bundle calls (codegen emits `__t.*`). */
export interface TraceApi {
  /** Node-start (emitted before the const statement of call nodes). */
  s(defId: string, nodeId: string): void;
  /** Node-end + port-value for `out`; returns `v` unchanged. */
  n<T>(defId: string, nodeId: string, v: T): T;
  /** First statement of every generated graph fn body. */
  enterDef(defId: string): void;
  /** In a `finally` around the body. */
  exitDef(): void;
  /** Wraps the return expression (records the output value). */
  ret<T>(defId: string, v: T): T;
}

export interface TraceRuntimeOptions {
  /** Receives each flushed batch of events, in order. */
  flush(events: TraceEvent[]): void;
  /** Hard cap on recorded events. Default 10_000. */
  maxEvents?: number;
  /** Hard cap on call depth. Default 1000. */
  maxDepth?: number;
  /** Clock (ms). Default `performance.now`. Injectable for tests. */
  now?(): number;
  /** Flush the buffer when this much time has passed. Default 16. */
  flushIntervalMs?: number;
  /** Flush the buffer when it holds this many events. Default 200. */
  flushBatchSize?: number;
}

interface Frame {
  defId: DefinitionId;
  callerNodeId: NodeId | null;
  callerDefId: DefinitionId | null;
  /** callPath for events emitted inside this frame (root frame: []). */
  path: NodeId[];
  /** Last node started via `s()` in this frame — the pending caller for any
   * definition entered while this frame is on top (persists across repeated
   * HOF invocations under one call node). */
  lastStarted: { defId: DefinitionId; nodeId: NodeId } | null;
}

/** The chain of call-site node ids that leads to a new frame. */
function callPathOf(parent: Frame | undefined, caller: Frame['lastStarted']): NodeId[] {
  if (!parent) return [];
  return caller ? [...parent.path, caller.nodeId] : parent.path;
}

export class TraceRuntime implements TraceApi {
  private readonly flushCb: (events: TraceEvent[]) => void;
  private readonly maxEvents: number;
  private readonly maxDepth: number;
  private readonly now: () => number;
  private readonly flushIntervalMs: number;
  private readonly flushBatchSize: number;
  private readonly t0: number;
  private lastFlushAt: number;
  private buffer: TraceEvent[] = [];
  private stack: Frame[] = [];
  private total = 0;
  private isTruncated = false;
  private rootReturn: ValueSnapshot | undefined;

  constructor(opts: TraceRuntimeOptions) {
    this.flushCb = opts.flush;
    this.maxEvents = opts.maxEvents ?? 10_000;
    this.maxDepth = opts.maxDepth ?? DEFAULT_MAX_DEPTH;
    this.now = opts.now ?? (() => performance.now());
    this.flushIntervalMs = opts.flushIntervalMs ?? 16;
    this.flushBatchSize = opts.flushBatchSize ?? 200;
    this.t0 = this.now();
    this.lastFlushAt = this.t0;
  }

  /** True once the event cap was hit and recording stopped. */
  get truncated(): boolean {
    return this.isTruncated;
  }

  /** Total events counted, including ones dropped past the cap. */
  get totalEvents(): number {
    return this.total;
  }

  /** Events actually recorded (≤ maxEvents). */
  get recordedEvents(): number {
    return Math.min(this.total, this.maxEvents);
  }

  /** Snapshot recorded by `ret` in the root frame, if it ran. */
  get entryReturn(): ValueSnapshot | undefined {
    return this.rootReturn;
  }

  // -------------------------------------------------------------------------
  // TraceApi
  // -------------------------------------------------------------------------

  s(defId: string, nodeId: string): void {
    const top = this.top();
    if (top) top.lastStarted = { defId, nodeId };
    const stamp = this.nextStamp();
    if (stamp) {
      this.push({
        type: 'node-start',
        seq: stamp.seq,
        t: stamp.t,
        callPath: this.path(),
        defId,
        nodeId,
      });
    }
  }

  n<T>(defId: string, nodeId: string, v: T): T {
    const callPath = this.path();
    const endStamp = this.nextStamp();
    if (endStamp) {
      this.push({
        type: 'node-end',
        seq: endStamp.seq,
        t: endStamp.t,
        callPath,
        defId,
        nodeId,
      });
    }
    const valueStamp = this.nextStamp();
    if (valueStamp) {
      this.push({
        type: 'port-value',
        seq: valueStamp.seq,
        t: valueStamp.t,
        callPath,
        defId,
        nodeId,
        portId: OUT_PORT,
        snapshot: snapshotValue(v),
      });
    }
    return v;
  }

  enterDef(defId: string): void {
    // Throw *before* pushing: `enterDef` is emitted outside the body's
    // try/finally, so an un-pushed frame is never popped. Beating the engine
    // to the stack overflow keeps the message actionable (a runaway recursion
    // is almost always a missing base case) and stops the frame stack from
    // growing without bound.
    if (this.stack.length >= this.maxDepth) {
      // The one allowed throw of Execution (ADR 0006). `enterDef` is called by
      // the generated code of the user. Only an exception can stop that code.
      // The worker catches it and reports it as the run error.
      // eslint-disable-next-line no-restricted-syntax -- see the comment above
      throw new RangeError(
        `Maximum call depth of ${this.maxDepth} exceeded — ${RECURSION_HELP}.`,
      );
    }
    const parent = this.top();
    const caller = parent?.lastStarted ?? null;
    this.stack.push({
      defId,
      callerNodeId: caller?.nodeId ?? null,
      callerDefId: caller?.defId ?? null,
      path: callPathOf(parent, caller),
      lastStarted: null,
    });
    if (caller && parent) this.pushCallEnter(parent, caller, defId);
  }

  private pushCallEnter(
    parent: Frame,
    caller: NonNullable<Frame['lastStarted']>,
    defId: string,
  ): void {
    const stamp = this.nextStamp();
    if (!stamp) return;
    this.push({
      type: 'call-enter',
      seq: stamp.seq,
      t: stamp.t,
      callPath: parent.path,
      callerNodeId: caller.nodeId,
      callerDefId: caller.defId,
      defId,
    });
  }

  exitDef(): void {
    const frame = this.stack.pop();
    if (!frame) return;
    if (frame.callerNodeId !== null && frame.callerDefId !== null) {
      const parent = this.top();
      const stamp = this.nextStamp();
      if (stamp) {
        this.push({
          type: 'call-exit',
          seq: stamp.seq,
          t: stamp.t,
          callPath: parent ? parent.path : [],
          callerNodeId: frame.callerNodeId,
          callerDefId: frame.callerDefId,
          defId: frame.defId,
        });
      }
    }
  }

  ret<T>(defId: string, v: T): T {
    void defId;
    if (this.stack.length === 1) this.rootReturn = snapshotValue(v);
    return v;
  }

  // -------------------------------------------------------------------------
  // Worker-side helpers (console capture + error reporting)
  // -------------------------------------------------------------------------

  log(level: 'log' | 'warn' | 'error', parts: unknown[]): void {
    const stamp = this.nextStamp();
    if (stamp) {
      this.push({
        type: 'log',
        seq: stamp.seq,
        t: stamp.t,
        level,
        parts: parts.map(snapshotValue),
      });
    }
  }

  /** Emit an `error` event; attributes the last-started node when the caller
   * does not provide an explicit location. */
  error(message: string, defId?: DefinitionId, nodeId?: NodeId): void {
    const at = defId !== undefined ? { defId, nodeId } : this.lastStartedNode();
    const stamp = this.nextStamp();
    if (stamp) {
      this.push({
        type: 'error',
        seq: stamp.seq,
        t: stamp.t,
        message,
        defId: at?.defId,
        nodeId: at?.nodeId,
      });
    }
  }

  /** Best-effort location of the innermost node currently executing. */
  lastStartedNode(): { defId: DefinitionId; nodeId: NodeId } | undefined {
    for (let i = this.stack.length - 1; i >= 0; i--) {
      const last = this.stack[i].lastStarted;
      if (last) return last;
    }
    return undefined;
  }

  /** Flush any buffered events immediately (end of run / before error post). */
  flushNow(): void {
    if (this.buffer.length > 0) this.doFlush(this.now());
  }

  // -------------------------------------------------------------------------
  // Internals
  // -------------------------------------------------------------------------

  private top(): Frame | undefined {
    return this.stack[this.stack.length - 1];
  }

  private path(): NodeId[] {
    return this.top()?.path ?? [];
  }

  /** Counts the event; returns its stamp, or null when past the cap (the
   * event is then dropped but the count keeps going). */
  private nextStamp(): { seq: number; t: number } | null {
    const seq = this.total++;
    if (seq >= this.maxEvents) {
      this.isTruncated = true;
      return null;
    }
    return { seq, t: this.now() - this.t0 };
  }

  private push(event: TraceEvent): void {
    this.buffer.push(event);
    const nowMs = this.now();
    if (
      this.buffer.length >= this.flushBatchSize ||
      nowMs - this.lastFlushAt >= this.flushIntervalMs
    ) {
      this.doFlush(nowMs);
    }
  }

  private doFlush(nowMs: number): void {
    const batch = this.buffer;
    this.buffer = [];
    this.lastFlushAt = nowMs;
    this.flushCb(batch);
  }
}
