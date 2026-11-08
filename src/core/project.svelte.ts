/**
 * The project store — single reactive source of truth for the app.
 *
 * UI components read state and call mutations here; they never import engine
 * modules directly. The engine orchestrator (wired at integration time)
 * watches `graphVersion` and refreshes `typecheck` / `generated` /
 * `runSummaries`, and writes `debug` + `runState` during runs and replay.
 */

import type {
  CodegenProblem,
  GeneratedFile,
  RunSummary,
  TypecheckResult,
  ValueSnapshot,
} from './contracts';
import {
  OUT_PORT,
  type Definition,
  type DefinitionId,
  type DefinitionIndex,
  type EdgeId,
  type GraphDefinition,
  type LiteralType,
  type NodeId,
  type PortId,
  type Project,
} from './types';
import { newDefinitionId, newEdgeId, newNodeId, sanitizeIdentifier } from './ids';
import { structuralConnectProblem } from './graph-ops';
import { libraryDefinitions } from '../library';
import { seedProject } from './seed';

export interface DebugState {
  /** Key: `${defId}:${nodeId}:${portId}` → last observed value. */
  portValues: Record<string, ValueSnapshot>;
  /** Keys `${defId}:${nodeId}`. */
  activeNodes: string[];
  visitedNodes: string[];
  errorNodes: string[];
}

export interface LogLine {
  level: 'log' | 'warn' | 'error';
  parts: ValueSnapshot[];
  t: number;
}

export interface RunState {
  status: 'idle' | 'running' | 'replay';
  logs: LogLine[];
  result?: ValueSnapshot;
  error?: string;
  startedAt?: number;
  durationMs?: number;
}

const emptyDebug = (): DebugState => ({
  portValues: {},
  activeNodes: [],
  visitedNodes: [],
  errorNodes: [],
});

export class ProjectStore {
  project = $state<Project>(seedProject());
  /** Bumped on every structural change; the orchestrator reacts to it. */
  graphVersion = $state(0);

  /** Breadcrumb trail of definition ids; last entry is the open canvas. */
  viewStack = $state<DefinitionId[]>([this.project.entryDefId]);

  selection = $state<{ nodes: NodeId[]; edges: EdgeId[] }>({ nodes: [], edges: [] });

  // Engine-produced state (written by the orchestrator only).
  typecheck = $state<TypecheckResult | null>(null);
  generatedFiles = $state<GeneratedFile[]>([]);
  codegenProblems = $state<CodegenProblem[]>([]);
  runSummaries = $state<RunSummary[]>([]);

  runState = $state<RunState>({ status: 'idle', logs: [] });
  debug = $state<DebugState>(emptyDebug());
  /** During replay: the snapshot being replayed renders instead of the live
   * project, and the code pane highlights `replayCodeLine`. */
  replayProject = $state<Project | null>(null);
  replayRunId = $state<string | null>(null);
  replayCodeLine = $state<{ path: string; line: number } | null>(null);

  /** Definition lookup across the current render source (live project or
   * replay snapshot) plus the built-in library. */
  get index(): DefinitionIndex {
    const source = this.replayProject ?? this.project;
    return {
      get: (id) => source.definitions[id] ?? libraryDefinitions.find((d) => d.id === id),
      all: () => [...Object.values(source.definitions), ...libraryDefinitions],
    };
  }

  /** Index over the live project only (used by mutations regardless of
   * replay state). */
  get liveIndex(): DefinitionIndex {
    return {
      get: (id) =>
        this.project.definitions[id] ?? libraryDefinitions.find((d) => d.id === id),
      all: () => [...Object.values(this.project.definitions), ...libraryDefinitions],
    };
  }

  get currentDefId(): DefinitionId {
    return this.viewStack[this.viewStack.length - 1];
  }

  get currentDef(): Definition | undefined {
    return this.index.get(this.currentDefId);
  }

  private touch() {
    this.graphVersion++;
  }

  // -------------------------------------------------------------------------
  // Navigation
  // -------------------------------------------------------------------------

  drillIn(defId: DefinitionId) {
    if (!this.index.get(defId)) return;
    this.viewStack = [...this.viewStack, defId];
    this.selection = { nodes: [], edges: [] };
  }

  /** Jump to a breadcrumb by index (0 = entry). */
  popTo(depth: number) {
    if (depth < 0 || depth >= this.viewStack.length) return;
    this.viewStack = this.viewStack.slice(0, depth + 1);
    this.selection = { nodes: [], edges: [] };
  }

  /** Replace the whole trail (replay drives this during zoom-ins). */
  setViewStack(stack: DefinitionId[]) {
    if (stack.length === 0) return;
    this.viewStack = [...stack];
  }

  // -------------------------------------------------------------------------
  // Graph mutations (all operate on the *live* project's current definition)
  // -------------------------------------------------------------------------

  private editableBody() {
    const def = this.project.definitions[this.currentDefId];
    if (!def || def.kind !== 'graph') return undefined;
    return def.body;
  }

  /** Recursion is allowed: a definition may call itself, directly or through
   * others. A recursive definition sometimes needs an explicit `returnType`
   * for tsc to type it — see `setDefinitionReturnType`. */
  addCallNode(defId: DefinitionId, x: number, y: number): NodeId | undefined {
    const body = this.editableBody();
    if (!body) return undefined;
    const id = newNodeId();
    body.nodes.push({ id, kind: 'call', defId, x, y });
    this.touch();
    return id;
  }

  addFnRefNode(defId: DefinitionId, x: number, y: number): NodeId | undefined {
    const body = this.editableBody();
    if (!body) return undefined;
    const id = newNodeId();
    body.nodes.push({ id, kind: 'fnref', defId, x, y });
    this.touch();
    return id;
  }

  addLiteralNode(
    type: LiteralType,
    value: unknown,
    x: number,
    y: number,
  ): NodeId | undefined {
    const body = this.editableBody();
    if (!body) return undefined;
    const id = newNodeId();
    body.nodes.push({
      id,
      kind: 'literal',
      literalType: type,
      literalValue: value,
      x,
      y,
    });
    this.touch();
    return id;
  }

  addInputNode(
    name: string,
    declaredType: string,
    x: number,
    y: number,
  ): NodeId | undefined {
    const body = this.editableBody();
    if (!body) return undefined;
    const used = new Set(
      body.nodes.filter((n) => n.kind === 'input').map((n) => n.portName),
    );
    let unique = sanitizeIdentifier(name);
    let i = 2;
    while (used.has(unique)) unique = `${sanitizeIdentifier(name)}${i++}`;
    const id = newNodeId();
    body.nodes.push({ id, kind: 'input', portName: unique, declaredType, x, y });
    this.touch();
    return id;
  }

  addOutputNode(x: number, y: number): NodeId | undefined {
    const body = this.editableBody();
    if (!body) return undefined;
    if (body.nodes.some((n) => n.kind === 'output')) return undefined; // single output
    const id = newNodeId();
    body.nodes.push({ id, kind: 'output', x, y });
    this.touch();
    return id;
  }

  moveNode(id: NodeId, x: number, y: number) {
    const body = this.editableBody();
    const node = body?.nodes.find((n) => n.id === id);
    if (!node) return;
    node.x = x;
    node.y = y;
    // Position changes don't affect semantics — no touch() (avoids
    // re-typechecking on every drag frame). Persisted on next structural
    // change or via explicit persist.
  }

  updateLiteral(id: NodeId, type: LiteralType, value: unknown) {
    const body = this.editableBody();
    const node = body?.nodes.find((n) => n.id === id && n.kind === 'literal');
    if (!node) return;
    node.literalType = type;
    node.literalValue = value;
    this.touch();
  }

  updateInputNode(id: NodeId, name: string, declaredType: string) {
    const body = this.editableBody();
    const node = body?.nodes.find((n) => n.id === id && n.kind === 'input');
    if (!body || !node) return;
    const clean = sanitizeIdentifier(name);
    const clash = body.nodes.some(
      (n) => n.kind === 'input' && n.id !== id && n.portName === clean,
    );
    if (!clash) node.portName = clean;
    node.declaredType = declaredType;
    this.touch();
  }

  /** Structural validation + wire-swap on the target port. Returns the new
   * edge id, or undefined if rejected. */
  connect(
    from: { node: NodeId; port: PortId },
    to: { node: NodeId; port: PortId },
  ): EdgeId | undefined {
    const body = this.editableBody();
    if (!body) return undefined;
    if (structuralConnectProblem(body, this.liveIndex, from, to)) return undefined;
    // An input port holds at most one wire — replace any existing one.
    const existing = body.edges.findIndex(
      (e) => e.to.node === to.node && e.to.port === to.port,
    );
    if (existing !== -1) body.edges.splice(existing, 1);
    const id = newEdgeId();
    body.edges.push({ id, from: { ...from }, to: { ...to } });
    this.touch();
    return id;
  }

  deleteEdges(ids: EdgeId[]) {
    const body = this.editableBody();
    if (!body || ids.length === 0) return;
    body.edges = body.edges.filter((e) => !ids.includes(e.id));
    this.touch();
  }

  deleteNodes(ids: NodeId[]) {
    const body = this.editableBody();
    if (!body || ids.length === 0) return;
    body.nodes = body.nodes.filter((n) => !ids.includes(n.id));
    body.edges = body.edges.filter(
      (e) => !ids.includes(e.from.node) && !ids.includes(e.to.node),
    );
    this.selection = { nodes: [], edges: [] };
    this.touch();
  }

  // -------------------------------------------------------------------------
  // Definition management
  // -------------------------------------------------------------------------

  private uniqueDefName(base: string): string {
    const taken = new Set(this.liveIndex.all().map((d) => d.name));
    let name = sanitizeIdentifier(base);
    let i = 2;
    while (taken.has(name)) name = `${sanitizeIdentifier(base)}${i++}`;
    return name;
  }

  /** Create a new empty reusable graph definition (with one input + output). */
  createGraphDefinition(baseName = 'myFunction'): DefinitionId {
    const id = newDefinitionId();
    const def: GraphDefinition = {
      id,
      kind: 'graph',
      name: this.uniqueDefName(baseName),
      origin: 'user',
      category: 'Project',
      body: {
        nodes: [
          {
            id: newNodeId(),
            kind: 'input',
            portName: 'x',
            declaredType: 'number',
            x: 80,
            y: 160,
          },
          { id: newNodeId(), kind: 'output', x: 560, y: 160 },
        ],
        edges: [],
      },
    };
    this.project.definitions[id] = def;
    this.touch();
    return id;
  }

  /** Create a user code definition (the escape hatch). */
  createCodeDefinition(baseName = 'myCode'): DefinitionId {
    const id = newDefinitionId();
    const name = this.uniqueDefName(baseName);
    this.project.definitions[id] = {
      id,
      kind: 'code',
      name,
      origin: 'user',
      category: 'Project',
      code: `export function ${name}(x: number): number {\n  return x;\n}\n`,
    };
    this.touch();
    return id;
  }

  /** Set (or clear, with an empty string) a graph definition's return type
   * annotation. Recursive definitions may need one: tsc will not infer the
   * return type of a function referenced in its own return expression. */
  setDefinitionReturnType(id: DefinitionId, returnType: string) {
    const def = this.project.definitions[id];
    if (!def || def.kind !== 'graph') return;
    const clean = returnType.trim();
    if (clean === (def.returnType ?? '')) return;
    if (clean === '') delete def.returnType;
    else def.returnType = clean;
    this.touch();
  }

  updateCodeDefinition(id: DefinitionId, code: string) {
    const def = this.project.definitions[id];
    if (!def || def.kind !== 'code') return;
    def.code = code;
    this.touch();
  }

  renameDefinition(id: DefinitionId, name: string) {
    const def = this.project.definitions[id];
    if (!def) return;
    // The entry stays `main` — the worker invokes it by that name.
    if (id === this.project.entryDefId) return;
    const clean = this.uniqueDefName(name);
    def.name = clean;
    this.touch();
  }

  /** Refuses when instances of the definition exist anywhere. */
  deleteDefinition(id: DefinitionId): boolean {
    const def = this.project.definitions[id];
    if (!def || id === this.project.entryDefId) return false;
    for (const other of Object.values(this.project.definitions)) {
      if (other.kind !== 'graph' || other.id === id) continue;
      if (other.body.nodes.some((n) => n.defId === id)) return false;
    }
    delete this.project.definitions[id];
    this.viewStack = this.viewStack.filter((d) => d !== id);
    if (this.viewStack.length === 0) this.viewStack = [this.project.entryDefId];
    this.touch();
    return true;
  }

  /** Replace the whole project (import / load from storage). */
  loadProject(project: Project) {
    this.project = project;
    this.viewStack = [project.entryDefId];
    this.selection = { nodes: [], edges: [] };
    this.debug = emptyDebug();
    this.replayProject = null;
    this.replayRunId = null;
    this.touch();
  }

  // -------------------------------------------------------------------------
  // Debug/run helpers (used by orchestrator + replay controller)
  // -------------------------------------------------------------------------

  resetDebug() {
    this.debug = emptyDebug();
    this.replayCodeLine = null;
  }

  setPortValue(
    defId: DefinitionId,
    nodeId: NodeId,
    portId: PortId,
    snapshot: ValueSnapshot,
  ) {
    this.debug.portValues[`${defId}:${nodeId}:${portId}`] = snapshot;
  }

  portValue(
    defId: DefinitionId,
    nodeId: NodeId,
    portId: PortId = OUT_PORT,
  ): ValueSnapshot | undefined {
    return this.debug.portValues[`${defId}:${nodeId}:${portId}`];
  }
}

export const store = new ProjectStore();
