/**
 * Integration layer: watches the project store, drives codegen + typecheck,
 * implements AppActions (run / export / replay / edge validation), and
 * persists state. It gets all its service ports from `AppPorts` (ADR 0005).
 */

import { DEFAULT_TIMEOUT_MS } from '../execution';
import type { AppPorts } from './ports';
import { replayController } from './ui/replay/ReplayController';
import { store } from './store.svelte';
import { registerActions, type AppActions } from './ui/app-actions';
import {
  type CodegenResult,
  type RunOutcome,
  type RunRecord,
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

class Orchestrator {
  private lastCodegen: CodegenResult | null = null;
  private refreshTimer: ReturnType<typeof setTimeout> | null = null;
  private canConnectCache = new Map<string, boolean>();
  private currentRun: { cancel(): void } | null = null;

  constructor(private readonly ports: AppPorts) {
    const saved = ports.storage.load();
    if (saved.ok && saved.value) store.loadProject(saved.value);
  }

  private get history() {
    return this.ports.history;
  }

  refreshNow = (): void => {
    try {
      const result = this.ports.codegen.generate(store.project, store.liveIndex);
      this.lastCodegen = result;
      store.generatedFiles = result.files;
      store.codegenProblems = result.problems;
      store.typecheck = this.ports.typeService.update(result.files, result.spans);
    } catch (err) {
      console.error('[codeblocks] refresh failed', err);
    }
    this.canConnectCache = new Map();
    this.ports.storage.save(store.project);
  };

  scheduleRefresh(): void {
    this.cancelScheduledRefresh();
    this.refreshTimer = setTimeout(this.refreshNow, REFRESH_DEBOUNCE_MS);
  }

  cancelScheduledRefresh(): void {
    if (this.refreshTimer) clearTimeout(this.refreshTimer);
    this.refreshTimer = null;
  }

  async refreshSummaries(): Promise<void> {
    try {
      store.runSummaries = await this.history.list();
    } catch (err) {
      console.error('[codeblocks] history list failed', err);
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

  async run(): Promise<void> {
    if (store.runState.status !== 'idle') return;
    const gen = this.refreshBeforeUse();
    if (!gen) return;

    const snapshot = cloneProject();
    const startedAt = Date.now();
    const events: TraceEvent[] = [];

    store.resetDebug();
    store.runState = { status: 'running', logs: [], startedAt };

    const handle = this.ports.runtime.execute({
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
    this.currentRun = handle;
    const outcome = await handle.done;
    this.currentRun = null;

    store.runState = {
      status: 'idle',
      logs: store.runState.logs,
      result: outcome.result,
      error: outcome.error,
      startedAt,
      durationMs: outcome.durationMs,
    };

    try {
      await this.history.save(
        this.buildRecord(gen, outcome, { startedAt, snapshot, events }),
      );
    } catch (err) {
      console.error('[codeblocks] history save failed', err);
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
      console.error('[codeblocks] export failed', zip.error);
      return;
    }
    const name =
      store.project.name.replace(/[^A-Za-z0-9_-]+/g, '-').toLowerCase() || 'codeblocks';
    const saved = this.ports.downloader.download(zip.value, `${name}.zip`);
    if (!saved.ok) console.error('[codeblocks] download failed', saved.error);
  }

  async startReplay(runId: string): Promise<void> {
    if (store.runState.status === 'running') return;
    if (store.runState.status === 'replay') replayController.stop();
    try {
      const run = await this.history.get(runId);
      if (!run) return;
      replayController.load(run);
      replayController.play();
    } catch (err) {
      console.error('[codeblocks] replay load failed', err);
    }
  }

  async setRunPinned(runId: string, pinned: boolean): Promise<void> {
    await this.history.setPinned(runId, pinned);
    await this.refreshSummaries();
  }

  async deleteRun(runId: string): Promise<void> {
    if (store.replayRunId === runId) replayController.stop();
    await this.history.remove(runId);
    await this.refreshSummaries();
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
    return this.ports.typeService.checkCandidate(gen.files, gen.spans, edgeId) === null;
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
