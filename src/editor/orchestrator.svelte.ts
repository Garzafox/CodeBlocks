/**
 * Integration layer: watches the project store, drives codegen + typecheck,
 * implements AppActions (run / export / replay / edge validation), and
 * persists state. It gets all its service ports from `AppPorts` (ADR 0005).
 */

import { DEFAULT_TIMEOUT_MS } from '../execution';
import type { AppPorts } from './ports';
import { RunArchive } from './run-archive';
import { replayController } from './ui/replay/ReplayController';
import { store } from './store.svelte';
import { registerActions, type AppActions } from './ui/app-actions';
import {
  type CodegenResult,
  type RunOutcome,
  type Result,
  type RunRecord,
  type StorageError,
  type TraceEvent,
  type NodeId,
  type PortId,
  type Project,
  connect,
  newEdgeId,
  newRunId,
  serializeProject,
} from '../modeling';

const REFRESH_DEBOUNCE_MS = 150;
const PALETTE_COLLAPSED_KEY = 'codeblocks.palette.collapsed.v1';

type Endpoint = { node: NodeId; port: PortId };

/** Mirror one live trace event into the store's debug and run state. */
function applyLiveEvent(e: TraceEvent): void {
  switch (e.type) {
    case 'port-value':
      store.setPortValue(e.defId, e.nodeId, e.portId, e.snapshot);
      break;
    case 'node-start': {
      const key = `${e.defId}:${e.nodeId}`;
      if (!store.debug.visitedNodes.includes(key)) {
        store.debug.visitedNodes.push(key);
      }
      break;
    }
    case 'log':
      store.runState.logs.push({ level: e.level, parts: e.parts, t: e.t });
      break;
    case 'error': {
      if (e.defId && e.nodeId) {
        const key = `${e.defId}:${e.nodeId}`;
        if (!store.debug.errorNodes.includes(key)) {
          store.debug.errorNodes.push(key);
        }
      }
      break;
    }
    default:
      break;
  }
}

function cloneProject(): Project {
  return JSON.parse(JSON.stringify(store.project));
}

/** The text for a notice about a failed port call. */
const failure = (what: string, error: { message: string }): string =>
  `${what}: ${error.message}`;

export class Orchestrator {
  private lastCodegen: CodegenResult | null = null;
  private refreshTimer: ReturnType<typeof setTimeout> | null = null;
  private canConnectCache = new Map<string, boolean>();
  private currentRun: { cancel(): void } | null = null;
  private readonly archive: RunArchive;

  constructor(private readonly ports: AppPorts) {
    this.archive = new RunArchive(ports.history);
    this.loadSavedProject();
  }

  private loadSavedProject(): void {
    const saved = this.ports.storage.load();
    if (!saved.ok) {
      store.setNotice(
        'project-load',
        'warn',
        failure('The saved project is not loaded', saved.error),
      );
      return;
    }
    if (!saved.value) return;
    const loaded = store.loadProject(saved.value);
    if (!loaded.ok) {
      store.setNotice(
        'project-load',
        'warn',
        failure('The saved project is not loaded', loaded.error),
      );
    }
  }

  refreshNow = (): void => {
    try {
      const result = this.ports.codegen.generate(store.project, store.liveIndex);
      this.lastCodegen = result;
      store.generatedFiles = result.files;
      store.codegenProblems = result.problems;
      this.applyTypecheck(this.ports.typeService.update(result.files, result.spans));
    } catch (err) {
      console.error('[codeblocks] refresh failed', err);
    }
    this.canConnectCache = new Map();
    this.persistProject();
  };

  /** A failed type check keeps the last good result and tells the user. */
  private applyTypecheck(typed: ReturnType<AppPorts['typeService']['update']>): void {
    if (typed.ok) {
      store.typecheck = typed.value;
      store.clearNotice('typecheck');
    } else {
      store.setNotice('typecheck', 'warn', failure('The type check failed', typed.error));
    }
  }

  private persistProject(): void {
    const saved = this.ports.storage.save(store.project);
    if (saved.ok) {
      store.clearNotice('project-save');
    } else {
      store.setNotice(
        'project-save',
        'warn',
        failure('The project is not saved in this browser', saved.error),
      );
    }
  }

  scheduleRefresh(): void {
    this.cancelScheduledRefresh();
    this.refreshTimer = setTimeout(this.refreshNow, REFRESH_DEBOUNCE_MS);
  }

  cancelScheduledRefresh(): void {
    if (this.refreshTimer) clearTimeout(this.refreshTimer);
    this.refreshTimer = null;
  }

  async refreshSummaries(): Promise<void> {
    const { summaries, error } = await this.archive.list();
    store.runSummaries = summaries;
    if (error) {
      store.setNotice(
        'history-list',
        'warn',
        failure('The run history is not read', error),
      );
    } else {
      store.clearNotice('history-list');
    }
  }

  /** Cancel the pending refresh and refresh now, so we use what the user sees. */
  private refreshBeforeUse(): CodegenResult | null {
    this.cancelScheduledRefresh();
    this.refreshNow();
    return this.lastCodegen;
  }

  private buildRecord(
    gen: CodegenResult,
    outcome: RunOutcome,
    meta: { startedAt: number; snapshot: Project; events: TraceEvent[] },
  ): RunRecord {
    return {
      id: newRunId(),
      startedAt: meta.startedAt,
      durationMs: outcome.durationMs,
      status: outcome.status,
      result: outcome.result,
      error: outcome.error,
      events: meta.events,
      truncated: outcome.truncated,
      pinned: false,
      projectSnapshot: meta.snapshot,
      generatedFiles: gen.files,
      spans: gen.spans,
    };
  }

  /** Starts the run. A run that cannot start ends as a run with the status `error`. */
  private async runProgram(
    gen: CodegenResult,
    events: TraceEvent[],
  ): Promise<RunOutcome> {
    const started = this.ports.runtime.execute({
      bundleTs: gen.bundle,
      entryIsAsync: gen.asyncDefs.has(store.project.entryDefId),
      timeoutMs: DEFAULT_TIMEOUT_MS,
      onEvent(batch) {
        for (const e of batch) {
          events.push(e);
          applyLiveEvent(e);
        }
      },
    });
    if (!started.ok) {
      return {
        status: 'error',
        error: started.error.message,
        durationMs: 0,
        truncated: false,
      };
    }
    this.currentRun = started.value;
    const outcome = await started.value.done;
    this.currentRun = null;
    return outcome;
  }

  async run(): Promise<void> {
    if (store.runState.status !== 'idle') return;
    const gen = this.refreshBeforeUse();
    if (!gen) return;

    const snapshot = cloneProject();
    const startedAt = Date.now();
    const events: TraceEvent[] = [];

    store.resetDebug();
    store.runState = { status: 'running', logs: [], startedAt };

    const outcome = await this.runProgram(gen, events);

    store.runState = {
      status: 'idle',
      logs: store.runState.logs,
      result: outcome.result,
      error: outcome.error,
      startedAt,
      durationMs: outcome.durationMs,
    };

    // The run stays in `store.runState` and in the archive, also when the save fails.
    const saved = await this.archive.save(
      this.buildRecord(gen, outcome, { startedAt, snapshot, events }),
    );
    if (saved.ok) {
      store.clearNotice('history-save');
    } else {
      store.setNotice(
        'history-save',
        'error',
        `This run is not saved in the history (${saved.error.message}). It stays in the list until you close the tab.`,
      );
    }
    await this.refreshSummaries();
  }

  cancelRun(): void {
    this.currentRun?.cancel();
  }

  async exportZip(): Promise<void> {
    const gen = this.refreshBeforeUse();
    if (!gen) return;
    const zip = this.ports.exporter.exportZip(gen.files, serializeProject(store.project));
    if (!zip.ok) {
      store.setNotice('export', 'error', failure('The export failed', zip.error));
      return;
    }
    const name =
      store.project.name.replace(/[^A-Za-z0-9_-]+/g, '-').toLowerCase() || 'codeblocks';
    const given = this.ports.downloader.download(zip.value, `${name}.zip`);
    if (given.ok) store.clearNotice('export');
    else store.setNotice('export', 'error', failure('The download failed', given.error));
  }

  async startReplay(runId: string): Promise<void> {
    if (store.runState.status === 'running') return;
    if (store.runState.status === 'replay') replayController.stop();
    const found = await this.archive.get(runId);
    if (!found.ok) {
      store.setNotice(
        'history-read',
        'warn',
        failure('The run is not read', found.error),
      );
      return;
    }
    store.clearNotice('history-read');
    if (!found.value) return;
    replayController.load(found.value);
    replayController.play();
  }

  async setRunPinned(runId: string, pinned: boolean): Promise<void> {
    this.noteWrite('The run is not changed', await this.archive.setPinned(runId, pinned));
    await this.refreshSummaries();
  }

  async deleteRun(runId: string): Promise<void> {
    if (store.replayRunId === runId) replayController.stop();
    this.noteWrite('The run is not deleted', await this.archive.remove(runId));
    await this.refreshSummaries();
  }

  private noteWrite(what: string, done: Result<void, StorageError>): void {
    if (done.ok) store.clearNotice('history-write');
    else store.setNotice('history-write', 'warn', failure(what, done.error));
  }

  /** Hypothetical edge: ask Modeling for the project with the candidate edge
   * (it replaces any edge on the target port), generate code, and ask tsc.
   * The live project does not change. */
  private candidateIsTypeable(from: Endpoint, to: Endpoint): boolean {
    const edgeId = newEdgeId();
    const edge = { id: edgeId, from: { ...from }, to: { ...to } };
    const next = connect(store.project, store.liveIndex, store.currentDefId, edge);
    if (!next.ok) return true; // not a typing problem — the canvas reports it
    const candidate = next.value;
    const index = {
      get: (id: string) => candidate.definitions[id] ?? store.liveIndex.get(id),
      all: () => store.liveIndex.all(),
    };
    const gen = this.ports.codegen.generate(candidate, index);
    const checked = this.ports.typeService.checkCandidate(gen.files, gen.spans, edgeId);
    // Fail open: the type check after the change flags a bad edge.
    return !checked.ok || checked.value === null;
  }

  canConnect(from: Endpoint, to: Endpoint): boolean {
    const key = `${from.node}:${from.port}→${to.node}:${to.port}`;
    const cached = this.canConnectCache.get(key);
    if (cached !== undefined) return cached;
    let ok: boolean;
    try {
      ok = this.candidateIsTypeable(from, to);
    } catch (err) {
      console.error('[codeblocks] canConnect failed', err);
      ok = true; // fail open — the post-hoc typecheck will flag bad edges
    }
    this.canConnectCache.set(key, ok);
    return ok;
  }

  loadPaletteCollapsed(): Record<string, boolean> {
    const stored = this.ports.preferences.get(PALETTE_COLLAPSED_KEY);
    const value = stored.ok ? stored.value : undefined;
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return {};
    return value as Record<string, boolean>;
  }

  savePaletteCollapsed(collapsed: Record<string, boolean>): void {
    this.ports.preferences.set(PALETTE_COLLAPSED_KEY, collapsed);
  }

  actions(): AppActions {
    return {
      loadPaletteCollapsed: () => this.loadPaletteCollapsed(),
      savePaletteCollapsed: (collapsed) => this.savePaletteCollapsed(collapsed),
      run: () => this.run(),
      cancelRun: () => this.cancelRun(),
      exportZip: () => this.exportZip(),
      startReplay: (runId) => this.startReplay(runId),
      stopReplay: () => replayController.stop(),
      setRunPinned: (runId, pinned) => this.setRunPinned(runId, pinned),
      deleteRun: (runId) => this.deleteRun(runId),
      canConnect: (from, to) => this.canConnect(from, to),
    };
  }
}

let initialized = false;

export function initOrchestrator(ports: AppPorts): () => void {
  if (initialized) return () => {};
  initialized = true;

  const orchestrator = new Orchestrator(ports);
  registerActions(orchestrator.actions());

  // React to structural changes.
  const stopEffect = $effect.root(() => {
    $effect(() => {
      void store.graphVersion;
      orchestrator.scheduleRefresh();
    });
  });

  orchestrator.refreshNow();
  void orchestrator.refreshSummaries();

  return () => {
    stopEffect();
    orchestrator.cancelScheduledRefresh();
    initialized = false;
  };
}
