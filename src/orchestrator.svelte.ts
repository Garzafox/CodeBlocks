/**
 * Integration layer: watches the project store, drives codegen + typecheck,
 * implements AppActions (run / export / replay / wire validation), and
 * persists state. This is the only module that imports engine code.
 */

import { codegen } from './engine/codegen';
import { createTypeService } from './engine/typecheck';
import { execute } from './engine/runtime';
import { createRunHistory } from './engine/history';
import { exportProjectZip, downloadBlob } from './engine/vfs';
import { replayController } from './ui/replay/ReplayController';
import { store } from './core/project.svelte';
import {
  registerActions,
  type AppActions,
  type CodegenResult,
  type RunOutcome,
  type RunRecord,
  type TraceEvent,
} from './core/contracts';
import type { NodeId, PortId, Project } from './core/types';
import { newEdgeId, newRunId } from './core/ids';
import {
  loadFromLocalStorage,
  saveToLocalStorage,
  serializeProject,
} from './core/serialize';

const REFRESH_DEBOUNCE_MS = 150;
const RUN_TIMEOUT_MS = 10_000;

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
  private readonly typeService = createTypeService();
  private readonly history = createRunHistory();
  private lastCodegen: CodegenResult | null = null;
  private refreshTimer: ReturnType<typeof setTimeout> | null = null;
  private canConnectCache = new Map<string, boolean>();
  private currentRun: { cancel(): void } | null = null;

  constructor() {
    const saved = loadFromLocalStorage();
    if (saved) store.loadProject(saved);
  }

  refreshNow = (): void => {
    try {
      const result = codegen.generate(store.project, store.liveIndex);
      this.lastCodegen = result;
      store.generatedFiles = result.files;
      store.codegenProblems = result.problems;
      store.typecheck = this.typeService.update(result.files, result.spans);
    } catch (err) {
      console.error('[codeblocks] refresh failed', err);
    }
    this.canConnectCache = new Map();
    saveToLocalStorage(store.project);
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

    const handle = execute({
      bundleTs: gen.bundle,
      entryIsAsync: gen.asyncDefs.has(store.project.entryDefId),
      timeoutMs: RUN_TIMEOUT_MS,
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
    const blob = exportProjectZip(gen.files, serializeProject(store.project));
    const name =
      store.project.name.replace(/[^A-Za-z0-9_-]+/g, '-').toLowerCase() || 'codeblocks';
    downloadBlob(blob, `${name}.zip`);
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

  /** Hypothetical wiring: clone the project, drop any wire already on the
   * target port, add the candidate edge, and ask tsc. */
  private candidateIsTypeable(from: Endpoint, to: Endpoint): boolean {
    const candidate = cloneProject();
    const def = candidate.definitions[store.currentDefId];
    if (!def || def.kind !== 'graph') return true;
    const edgeId = newEdgeId();
    def.body.edges = def.body.edges.filter(
      (e) => !(e.to.node === to.node && e.to.port === to.port),
    );
    def.body.edges.push({ id: edgeId, from: { ...from }, to: { ...to } });
    const index = {
      get: (id: string) => candidate.definitions[id] ?? store.liveIndex.get(id),
      all: () => store.liveIndex.all(),
    };
    const gen = codegen.generate(candidate, index);
    return this.typeService.checkCandidate(gen.files, gen.spans, edgeId) === null;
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
      ok = true; // fail open — the post-hoc typecheck will flag bad wires
    }
    this.canConnectCache.set(key, ok);
    return ok;
  }

  actions(): AppActions {
    return {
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

export function initOrchestrator(): () => void {
  if (initialized) return () => {};
  initialized = true;

  const orchestrator = new Orchestrator();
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
