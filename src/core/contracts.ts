/**
 * Engine module contracts. Every engine module (codegen, typecheck, runtime,
 * history) implements exactly these shapes; the UI consumes them only through
 * the project store and the AppActions registry. Keep this file dependency-free
 * apart from ./types.
 */

import type {
  DefinitionId,
  DefinitionIndex,
  EdgeId,
  NodeId,
  PortId,
  Project,
} from './types';

// ---------------------------------------------------------------------------
// Codegen
// ---------------------------------------------------------------------------

export interface GeneratedFile {
  /** Virtual path, e.g. `definitions/sum.ts`, `main.ts`. */
  path: string;
  content: string;
}

/** Maps graph entities to spans in the generated (display) files. Offsets are
 * 0-based character offsets into the file's content. */
export interface SpanMap {
  /** The argument expression generated for each edge's target port — used to
   * map type diagnostics back onto wires. */
  edgeSpans: Record<EdgeId, { path: string; start: number; length: number }>;
  /** The statement (or expression) generated for each node — used for replay
   * code-pane sync and execution highlighting. Key: `${defId}:${nodeId}`. */
  nodeSpans: Record<
    string,
    { path: string; start: number; length: number; line: number }
  >;
  /** Position of the declared `v_<node>` identifier (or equivalent) whose
   * inferred type is the node's `out` port type. Key: `${defId}:${nodeId}`. */
  outPortPositions: Record<string, { path: string; pos: number }>;
  /** Position of the call expression for each call node — the typecheck
   * service resolves the signature here to report input-port types.
   * Key: `${defId}:${nodeId}`. */
  callPositions: Record<string, { path: string; pos: number }>;
}

export interface CodegenResult {
  /** Clean display/export build. One file per reachable definition (library
   * definitions included) + `main.ts` entry. Deterministic output. */
  files: GeneratedFile[];
  /** Single concatenated TS module for the worker: all definitions in
   * dependency order, imports/exports stripped, instrumented with `__t.*`
   * trace calls. Ends with the declaration of `main`. Does NOT include the
   * trace runtime itself (the worker provides `__t`). */
  bundle: string;
  spans: SpanMap;
  /** Definitions whose generated function is async. */
  asyncDefs: Set<DefinitionId>;
  /** Definitions actually reachable from the entry (used by the VFS pane). */
  reachable: Set<DefinitionId>;
  /** Non-fatal problems (e.g. missing connection, unknown definition). */
  problems: CodegenProblem[];
}

export interface CodegenProblem {
  defId: DefinitionId;
  nodeId?: NodeId;
  message: string;
}

export interface Codegen {
  generate(project: Project, index: DefinitionIndex): CodegenResult;
}

// ---------------------------------------------------------------------------
// Typecheck
// ---------------------------------------------------------------------------

export interface EdgeDiagnostic {
  message: string;
}

export interface TypecheckResult {
  /** Human-readable errors keyed by edge — invalid wires. */
  edgeErrors: Record<EdgeId, string[]>;
  /** Pretty-printed TS type per port. Key: `${defId}:${nodeId}:${portId}`.
   * For lazy ports the displayed type is the thunk's return type. */
  portTypes: Record<string, string>;
  /** Errors not attributable to a specific edge, keyed by definition. */
  defErrors: Record<DefinitionId, string[]>;
  /** All raw diagnostics per generated file (for the code pane gutter). */
  fileDiagnostics: Record<string, { message: string; start: number; length: number }[]>;
}

export interface TypeService {
  /** Re-typecheck after codegen. Incremental under the hood; safe to call
   * frequently (callers debounce). */
  update(files: GeneratedFile[], spans: SpanMap): TypecheckResult;
  /** Would adding `candidateEdgeId` (already included in `files`/`spans` by
   * the caller, via a scratch codegen pass) produce errors on that edge?
   * Returns null when the wire is valid, else the first error message.
   * Must not disturb the state produced by `update`. */
  checkCandidate(
    files: GeneratedFile[],
    spans: SpanMap,
    candidateEdgeId: EdgeId,
  ): string | null;
}

// ---------------------------------------------------------------------------
// Runtime (worker execution + tracing)
// ---------------------------------------------------------------------------

/** Serialized, truncation-safe rendering of a runtime value. */
export interface ValueSnapshot {
  /** Short single-line preview, e.g. `[1, 2, 3, …+7]`, `"hi"`, `ƒ square`. */
  preview: string;
  /** Structured-clone-safe deep copy, truncated (depth ≤ 4, ≤ 20 items per
   * level, strings ≤ 200 chars). Functions become `{__fn: name}`. */
  value: unknown;
  truncated?: boolean;
}

/** `callPath` identifies the dynamic call-frame chain: the ids of the call
 * nodes traversed from the entry down to (but excluding) the current frame's
 * own nodes. Root frame = []. */
export type TraceEvent =
  | {
      type: 'node-start';
      seq: number;
      t: number;
      callPath: NodeId[];
      defId: DefinitionId;
      nodeId: NodeId;
    }
  | {
      type: 'node-end';
      seq: number;
      t: number;
      callPath: NodeId[];
      defId: DefinitionId;
      nodeId: NodeId;
    }
  | {
      type: 'port-value';
      seq: number;
      t: number;
      callPath: NodeId[];
      defId: DefinitionId;
      nodeId: NodeId;
      portId: PortId;
      snapshot: ValueSnapshot;
    }
  | {
      type: 'call-enter';
      seq: number;
      t: number;
      callPath: NodeId[];
      callerNodeId: NodeId;
      callerDefId: DefinitionId;
      defId: DefinitionId;
    }
  | {
      type: 'call-exit';
      seq: number;
      t: number;
      callPath: NodeId[];
      callerNodeId: NodeId;
      callerDefId: DefinitionId;
      defId: DefinitionId;
    }
  | {
      type: 'log';
      seq: number;
      t: number;
      level: 'log' | 'warn' | 'error';
      parts: ValueSnapshot[];
    }
  | {
      type: 'error';
      seq: number;
      t: number;
      message: string;
      defId?: DefinitionId;
      nodeId?: NodeId;
    };

export type RunStatus = 'ok' | 'error' | 'cancelled' | 'timeout';

export interface RunHandle {
  cancel(): void;
  /** Resolves when the run finishes (any status); never rejects. */
  done: Promise<RunOutcome>;
}

export interface RunOutcome {
  status: RunStatus;
  result?: ValueSnapshot;
  error?: string;
  durationMs: number;
  /** True when the trace hit the event cap and stopped recording. */
  truncated: boolean;
}

export interface ExecuteOptions {
  /** Instrumented TS bundle from codegen (the runtime transpiles TS → JS). */
  bundleTs: string;
  entryIsAsync: boolean;
  /** Streamed in order, possibly batched. */
  onEvent(events: TraceEvent[]): void;
  timeoutMs?: number; // default 10_000
  maxEvents?: number; // default 10_000
}

export interface Runtime {
  execute(opts: ExecuteOptions): RunHandle;
}

// ---------------------------------------------------------------------------
// Run history (IndexedDB)
// ---------------------------------------------------------------------------

export interface RunRecord {
  id: string;
  startedAt: number;
  durationMs: number;
  status: RunStatus;
  result?: ValueSnapshot;
  error?: string;
  events: TraceEvent[];
  truncated: boolean;
  pinned: boolean;
  /** Snapshot of the project at run time — replay renders this, not the live
   * (possibly edited) project. */
  projectSnapshot: Project;
  /** Display files + spans at run time, for replay code-pane sync. */
  generatedFiles: GeneratedFile[];
  spans: SpanMap;
}

export interface RunSummary {
  id: string;
  startedAt: number;
  durationMs: number;
  status: RunStatus;
  resultPreview?: string;
  error?: string;
  pinned: boolean;
  eventCount: number;
}

export interface RunHistory {
  /** Persists a run and evicts oldest unpinned runs beyond the cap (20). */
  save(run: RunRecord): Promise<void>;
  list(): Promise<RunSummary[]>; // newest first
  get(id: string): Promise<RunRecord | undefined>;
  setPinned(id: string, pinned: boolean): Promise<void>;
  remove(id: string): Promise<void>;
}

// ---------------------------------------------------------------------------
// App actions (registered at integration time; UI calls through here)
// ---------------------------------------------------------------------------

export interface AppActions {
  run(): Promise<void>;
  cancelRun(): void;
  exportZip(): Promise<void>;
  startReplay(runId: string): Promise<void>;
  stopReplay(): void;
  setRunPinned(runId: string, pinned: boolean): Promise<void>;
  deleteRun(runId: string): Promise<void>;
  /** Live-wire validation used by the canvas while dragging a connection. */
  canConnect(
    from: { node: NodeId; port: PortId },
    to: { node: NodeId; port: PortId },
  ): boolean;
}

let registered: AppActions | null = null;
export function registerActions(a: AppActions): void {
  registered = a;
}
export function getActions(): AppActions {
  if (!registered) throw new Error('AppActions not registered yet');
  return registered;
}
