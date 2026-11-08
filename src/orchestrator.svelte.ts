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
  type CodegenResult,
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

let initialized = false;

export function initOrchestrator(): () => void {
  if (initialized) return () => {};
  initialized = true;

  const typeService = createTypeService();
  const history = createRunHistory();

  let lastCodegen: CodegenResult | null = null;
  let refreshTimer: ReturnType<typeof setTimeout> | null = null;
  let canConnectCache = new Map<string, boolean>();
  let currentRun: { cancel(): void } | null = null;

  const saved = loadFromLocalStorage();
  if (saved) store.loadProject(saved);

  function refreshNow() {
    try {
      const result = codegen.generate(store.project, store.liveIndex);
      lastCodegen = result;
      store.generatedFiles = result.files;
      store.codegenProblems = result.problems;
      store.typecheck = typeService.update(result.files, result.spans);
    } catch (err) {
      console.error('[codeblocks] refresh failed', err);
    }
    canConnectCache = new Map();
    saveToLocalStorage(store.project);
  }

  function scheduleRefresh() {
    if (refreshTimer) clearTimeout(refreshTimer);
    refreshTimer = setTimeout(refreshNow, REFRESH_DEBOUNCE_MS);
  }

  async function refreshSummaries() {
    try {
      store.runSummaries = await history.list();
    } catch (err) {
      console.error('[codeblocks] history list failed', err);
    }
  }

  function applyLiveEvent(e: TraceEvent) {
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

  registerActions({
    async run() {
      if (store.runState.status !== 'idle') return;
      // Make sure we run exactly what the user sees.
      if (refreshTimer) {
        clearTimeout(refreshTimer);
        refreshTimer = null;
      }
      refreshNow();
      const gen = lastCodegen;
      if (!gen) return;

      const snapshot: Project = JSON.parse(JSON.stringify(store.project));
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
      currentRun = handle;
      const outcome = await handle.done;
      currentRun = null;

      store.runState = {
        status: 'idle',
        logs: store.runState.logs,
        result: outcome.result,
        error: outcome.error,
        startedAt,
        durationMs: outcome.durationMs,
      };

      const record: RunRecord = {
        id: newRunId(),
        startedAt,
        durationMs: outcome.durationMs,
        status: outcome.status,
        result: outcome.result,
        error: outcome.error,
        events,
        truncated: outcome.truncated,
        pinned: false,
        projectSnapshot: snapshot,
        generatedFiles: gen.files,
        spans: gen.spans,
      };
      try {
        await history.save(record);
      } catch (err) {
        console.error('[codeblocks] history save failed', err);
      }
      await refreshSummaries();
    },

    cancelRun() {
      currentRun?.cancel();
    },

    async exportZip() {
      if (refreshTimer) {
        clearTimeout(refreshTimer);
        refreshTimer = null;
      }
      refreshNow();
      if (!lastCodegen) return;
      const blob = exportProjectZip(lastCodegen.files, serializeProject(store.project));
      const name =
        store.project.name.replace(/[^A-Za-z0-9_-]+/g, '-').toLowerCase() || 'codeblocks';
      downloadBlob(blob, `${name}.zip`);
    },

    async startReplay(runId) {
      if (store.runState.status === 'running') return;
      if (store.runState.status === 'replay') replayController.stop();
      try {
        const run = await history.get(runId);
        if (!run) return;
        replayController.load(run);
        replayController.play();
      } catch (err) {
        console.error('[codeblocks] replay load failed', err);
      }
    },

    stopReplay() {
      replayController.stop();
    },

    async setRunPinned(runId, pinned) {
      await history.setPinned(runId, pinned);
      await refreshSummaries();
    },

    async deleteRun(runId) {
      if (store.replayRunId === runId) replayController.stop();
      await history.remove(runId);
      await refreshSummaries();
    },

    canConnect(from: { node: NodeId; port: PortId }, to: { node: NodeId; port: PortId }) {
      const key = `${from.node}:${from.port}→${to.node}:${to.port}`;
      const cached = canConnectCache.get(key);
      if (cached !== undefined) return cached;
      let ok = true;
      try {
        // Hypothetical wiring: clone the project, drop any wire already on
        // the target port, add the candidate edge, and ask tsc.
        const candidate: Project = JSON.parse(JSON.stringify(store.project));
        const def = candidate.definitions[store.currentDefId];
        if (def && def.kind === 'graph') {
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
          ok = typeService.checkCandidate(gen.files, gen.spans, edgeId) === null;
        }
      } catch (err) {
        console.error('[codeblocks] canConnect failed', err);
        ok = true; // fail open — the post-hoc typecheck will flag bad wires
      }
      canConnectCache.set(key, ok);
      return ok;
    },
  });

  // React to structural changes.
  const stopEffect = $effect.root(() => {
    $effect(() => {
      void store.graphVersion;
      scheduleRefresh();
    });
  });

  refreshNow();
  void refreshSummaries();

  return () => {
    stopEffect();
    if (refreshTimer) clearTimeout(refreshTimer);
    initialized = false;
  };
}
