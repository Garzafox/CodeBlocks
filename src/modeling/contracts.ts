/**
 * Shared contracts. Compilation and Execution implement exactly these shapes.
 * Modeling publishes them, so that Compilation, Execution and Editor share one
 * set of types without depending on each other (see ADR 0003).
 * The service ports in this file are implemented by adapters (see ADR 0005).
 * This file holds types only. Keep it free of code and free of imports
 * apart from ./types, ./result and ./errors.
 */

import type {
  DefinitionId,
  DefinitionIndex,
  EdgeId,
  NodeId,
  PortId,
  Project,
} from './types';
import type { ExportError, RuntimeError, StorageError, TypeServiceError } from './errors';
import type { Result } from './result';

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
   * map type diagnostics back onto edges. */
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

export interface TypecheckResult {
  /** Human-readable errors keyed by edge — invalid edges. */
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
  update(
    files: GeneratedFile[],
    spans: SpanMap,
  ): Result<TypecheckResult, TypeServiceError>;
  /** Would adding `candidateEdgeId` (already included in `files`/`spans` by
   * the caller, via a scratch codegen pass) produce errors on that edge?
   * Returns `ok(null)` when the edge is valid, else `ok(message)` with the
   * first error message. An `err` means that the check itself failed.
   * Must not disturb the state produced by `update`. */
  checkCandidate(
    files: GeneratedFile[],
    spans: SpanMap,
    candidateEdgeId: EdgeId,
  ): Result<string | null, TypeServiceError>;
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
  /** An `err` means that the run could not start. Once a run starts, each
   * ending (also an error in the user code) is a `RunOutcome` of `done`. */
  execute(opts: ExecuteOptions): Result<RunHandle, RuntimeError>;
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
  /** True when the history could not save the run. It stays in memory only. */
  unsaved?: boolean;
}

export interface RunHistory {
  /** Persists a run and evicts oldest unpinned runs beyond the cap (20). */
  save(run: RunRecord): Promise<Result<void, StorageError>>;
  list(): Promise<Result<RunSummary[], StorageError>>; // newest first
  /** `ok(undefined)` means that no run has this id. */
  get(id: string): Promise<Result<RunRecord | undefined, StorageError>>;
  setPinned(id: string, pinned: boolean): Promise<Result<void, StorageError>>;
  remove(id: string): Promise<Result<void, StorageError>>;
}

// ---------------------------------------------------------------------------
// Export
// ---------------------------------------------------------------------------

export interface ProjectExporter {
  /** Packs the generated files and the project JSON into a runnable zip. */
  exportZip(files: GeneratedFile[], projectJson: string): Result<Blob, ExportError>;
}
