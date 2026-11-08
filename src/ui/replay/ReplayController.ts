/**
 * ReplayController — drives playback of a persisted RunRecord against the
 * store. Plain class (no Svelte): the ReplayBar subscribes for transport
 * state; everything visual flows through the project store + camera facade.
 *
 * Play and seek share one pure-ish `applyEvent(event, animate)` routine:
 * play applies events on a rAF clock over the recorded `t` timeline (scaled
 * by speed, with a minimum dwell per visible event) and animates the camera
 * on call-enter/exit; seek folds events up to the target index instantly.
 */

import type { RunRecord, TraceEvent } from '../../core/contracts';
import type { DefinitionId, NodeId } from '../../core/types';
import { store } from '../../core/project.svelte';
import { getCamera } from './camera';

/** Minimum on-screen time per visible event at 1× speed. */
const MIN_DWELL_MS = 120;

/** Events whose effect should linger on screen before the next one lands. */
const VISIBLE_EVENTS: ReadonlySet<TraceEvent['type']> = new Set([
  'node-start',
  'call-enter',
  'call-exit',
  'log',
  'error',
]);

type CallEnterEvent = Extract<TraceEvent, { type: 'call-enter' }>;
type CallExitEvent = Extract<TraceEvent, { type: 'call-exit' }>;

export interface ReplayTransportState {
  loaded: boolean;
  playing: boolean;
  speed: number;
  /** Number of events applied so far (scrubber position). */
  index: number;
  total: number;
  startedAt: number | null;
  finished: boolean;
}

function nextFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

export class ReplayController {
  private run: RunRecord | null = null;
  private index = 0;
  private playing = false;
  private speed = 1;
  private raf = 0;
  private nextEventAt = 0;
  /** True while an animated (async) event apply is in flight. */
  private applying = false;
  /** Bumped on load/stop so stale async applies become no-ops. */
  private session = 0;
  private listeners = new Set<() => void>();

  // -------------------------------------------------------------------------
  // Public API
  // -------------------------------------------------------------------------

  load(run: RunRecord): void {
    this.pauseInternal();
    this.session++;
    this.applying = false;
    this.run = run;
    this.index = 0;
    this.speed = 1;
    store.replayProject = run.projectSnapshot;
    store.replayRunId = run.id;
    store.runState = { status: 'replay', logs: [], startedAt: run.startedAt };
    store.resetDebug();
    store.setViewStack([run.projectSnapshot.entryDefId]);
    void getCamera()?.fitAll({ duration: 400 });
    this.notify();
  }

  play(): void {
    if (!this.run || this.playing) return;
    if (this.index >= this.run.events.length) this.applyUpTo(0); // replay from start
    this.playing = true;
    this.nextEventAt = performance.now();
    this.raf = requestAnimationFrame(this.tick);
    this.notify();
  }

  pause(): void {
    this.pauseInternal();
    this.notify();
  }

  /** Apply exactly one event (animated), staying paused. */
  async stepOnce(): Promise<void> {
    if (!this.run || this.applying) return;
    this.pauseInternal();
    if (this.index >= this.run.events.length) return;
    const event = this.run.events[this.index];
    this.index++;
    const session = this.session;
    const pending = this.applyEvent(event, true);
    if (pending) {
      this.applying = true;
      try {
        await pending;
      } finally {
        if (session === this.session) this.applying = false;
      }
    }
    if (session !== this.session) return;
    this.syncOutcome();
    this.notify();
  }

  /** Jump to a fraction of the event timeline — state is rebuilt instantly
   * (no camera animation) by folding events up to the target index. */
  seek(fraction: number): void {
    if (!this.run) return;
    const total = this.run.events.length;
    const clamped = Math.min(1, Math.max(0, fraction));
    this.applyUpTo(Math.round(clamped * total));
    this.nextEventAt = performance.now() + MIN_DWELL_MS / this.speed;
    this.notify();
  }

  setSpeed(speed: number): void {
    if (speed > 0) this.speed = speed;
    this.notify();
  }

  /** Exit replay and restore the live project. */
  stop(): void {
    this.pauseInternal();
    this.session++;
    this.applying = false;
    this.run = null;
    this.index = 0;
    store.replayProject = null;
    store.replayRunId = null;
    store.runState = { status: 'idle', logs: [] };
    store.resetDebug();
    store.setViewStack([store.project.entryDefId]);
    this.notify();
  }

  // -------------------------------------------------------------------------
  // Transport state (for the ReplayBar)
  // -------------------------------------------------------------------------

  getState(): ReplayTransportState {
    return {
      loaded: this.run !== null,
      playing: this.playing,
      speed: this.speed,
      index: this.index,
      total: this.run?.events.length ?? 0,
      startedAt: this.run?.startedAt ?? null,
      finished: this.run !== null && this.index >= this.run.events.length,
    };
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  // -------------------------------------------------------------------------
  // Playback clock
  // -------------------------------------------------------------------------

  private tick = (): void => {
    if (!this.playing) return;
    this.raf = requestAnimationFrame(this.tick);
    if (this.applying || !this.run) return;
    if (performance.now() < this.nextEventAt) return;
    if (this.index >= this.run.events.length) {
      this.finishPlayback();
      return;
    }
    const event = this.run.events[this.index];
    this.index++;
    const session = this.session;
    const pending = this.applyEvent(event, true);
    if (pending) {
      this.applying = true;
      void pending.then(() => {
        if (session !== this.session) return;
        this.applying = false;
        this.scheduleAfter(event);
      });
    } else {
      this.scheduleAfter(event);
    }
  };

  private scheduleAfter(applied: TraceEvent): void {
    if (!this.run) return;
    if (this.index >= this.run.events.length) {
      this.finishPlayback();
      return;
    }
    const next = this.run.events[this.index];
    const recordedGap = Math.max(0, next.t - applied.t);
    const dwell = VISIBLE_EVENTS.has(applied.type) ? MIN_DWELL_MS : 0;
    this.nextEventAt = performance.now() + Math.max(recordedGap, dwell) / this.speed;
    this.notify();
  }

  private finishPlayback(): void {
    this.syncOutcome();
    this.pauseInternal();
    this.notify();
  }

  private pauseInternal(): void {
    this.playing = false;
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  // -------------------------------------------------------------------------
  // Event application (shared by play, step, and seek)
  // -------------------------------------------------------------------------

  /** Rebuild replay state instantly from event 0 to `target` (exclusive). */
  private applyUpTo(target: number): void {
    if (!this.run) return;
    store.resetDebug();
    store.runState.logs = [];
    store.runState.error = undefined;
    store.runState.result = undefined;
    store.runState.durationMs = undefined;
    store.setViewStack([this.run.projectSnapshot.entryDefId]);
    const end = Math.min(target, this.run.events.length);
    for (let i = 0; i < end; i++) {
      void this.applyEvent(this.run.events[i], false);
    }
    this.index = end;
    this.syncOutcome();
  }

  /** Once every event has been applied, surface the recorded outcome. */
  private syncOutcome(): void {
    if (!this.run || this.index < this.run.events.length) return;
    store.runState.result = this.run.result;
    if (this.run.error !== undefined) store.runState.error = this.run.error;
    store.runState.durationMs = this.run.durationMs;
  }

  /** Apply one trace event to the store. Synchronous unless `animate` and the
   * event drives a camera move (call-enter / call-exit). */
  private applyEvent(event: TraceEvent, animate: boolean): Promise<void> | void {
    switch (event.type) {
      case 'node-start':
        return this.onNodeStart(event);
      case 'node-end':
        return this.onNodeEnd(event);
      case 'port-value':
        store.setPortValue(event.defId, event.nodeId, event.portId, event.snapshot);
        this.syncCodeLine(event.defId, event.nodeId);
        return;
      case 'log':
        store.runState.logs.push({ level: event.level, parts: event.parts, t: event.t });
        return;
      case 'error':
        return this.onError(event);
      case 'call-enter':
        return this.onCallEnter(event, animate);
      case 'call-exit':
        return this.onCallExit(event, animate);
    }
  }

  private onNodeStart(event: Extract<TraceEvent, { type: 'node-start' }>): void {
    const key = `${event.defId}:${event.nodeId}`;
    if (!store.debug.activeNodes.includes(key)) store.debug.activeNodes.push(key);
    if (!store.debug.visitedNodes.includes(key)) store.debug.visitedNodes.push(key);
    this.syncCodeLine(event.defId, event.nodeId);
  }

  private onNodeEnd(event: Extract<TraceEvent, { type: 'node-end' }>): void {
    const key = `${event.defId}:${event.nodeId}`;
    store.debug.activeNodes = store.debug.activeNodes.filter((k) => k !== key);
    if (!store.debug.visitedNodes.includes(key)) store.debug.visitedNodes.push(key);
    this.syncCodeLine(event.defId, event.nodeId);
  }

  private onError(event: Extract<TraceEvent, { type: 'error' }>): void {
    store.runState.error = event.message;
    if (!event.defId || !event.nodeId) return;
    const key = `${event.defId}:${event.nodeId}`;
    if (!store.debug.errorNodes.includes(key)) store.debug.errorNodes.push(key);
    this.syncCodeLine(event.defId, event.nodeId);
  }

  private onCallEnter(event: CallEnterEvent, animate: boolean): Promise<void> | void {
    this.syncCodeLine(event.callerDefId, event.callerNodeId);
    if (animate) return this.animateCallEnter(event);
    store.setViewStack([...store.viewStack, event.defId]);
  }

  private onCallExit(event: CallExitEvent, animate: boolean): Promise<void> | void {
    if (animate) return this.animateCallExit(event);
    this.popViewStack();
    this.syncCodeLine(event.callerDefId, event.callerNodeId);
  }

  /** Zoom onto the caller node, drill into the callee, fit its subgraph. */
  private async animateCallEnter(event: CallEnterEvent): Promise<void> {
    const session = this.session;
    await getCamera()?.focusNode(event.callerNodeId, { tight: true });
    if (session !== this.session) return;
    store.setViewStack([...store.viewStack, event.defId]);
    await nextFrame(); // let the canvas render the subgraph first
    if (session !== this.session) return;
    await getCamera()?.fitAll();
  }

  /** Pop back out and settle gently on the caller node. */
  private async animateCallExit(event: CallExitEvent): Promise<void> {
    const session = this.session;
    this.popViewStack();
    this.syncCodeLine(event.callerDefId, event.callerNodeId);
    await nextFrame();
    if (session !== this.session) return;
    await getCamera()?.focusNode(event.callerNodeId, { padding: 0.5 });
  }

  private popViewStack(): void {
    if (store.viewStack.length > 1) {
      store.setViewStack(store.viewStack.slice(0, -1));
    }
  }

  private syncCodeLine(defId: DefinitionId, nodeId: NodeId): void {
    const span = this.run?.spans.nodeSpans[`${defId}:${nodeId}`];
    if (span) store.replayCodeLine = { path: span.path, line: span.line };
  }

  private notify(): void {
    for (const listener of this.listeners) listener();
  }
}

/** Singleton the integrator drives from AppActions (startReplay/stopReplay). */
export const replayController = new ReplayController();
