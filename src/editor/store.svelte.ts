/**
 * The project store — single reactive source of truth for the app.
 *
 * UI components read state and call mutations here; they never import engine
 * modules directly. The orchestrator
 * watches `graphVersion` and refreshes `typecheck` / `generated` /
 * `runSummaries`, and writes `debug` + `runState` during runs and replay.
 */

import {
  type CodegenProblem,
  type Definition,
  type DefinitionId,
  type DefinitionIndex,
  type DomainError,
  type EdgeId,
  type GeneratedFile,
  type GraphBody,
  type GraphDefinition,
  type GraphNode,
  type LiteralType,
  type NodeId,
  type PortId,
  type Project,
  type Result,
  type RunSummary,
  type TypecheckResult,
  type ValueSnapshot,
  OUT_PORT,
  addDefinition,
  addNode,
  connect,
  deleteDefinition,
  moveNode,
  newDefinitionId,
  newEdgeId,
  newNodeId,
  removeEdges,
  removeNodes,
  renameDefinition,
  sanitizeIdentifier,
  seedProject,
  setReturnType,
  uniqueDefinitionName,
  uniqueInputName,
  updateCode,
  updateInputNode,
  updateLiteral,
  validateProject,
} from '@codeblocks/core/modeling';
import { libraryDefinitions } from '@codeblocks/core/library';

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

/** A message for the user about a failure that the app can survive. */
export interface Notice {
  /** A new notice with the same key replaces the old one. */
  key: string;
  level: 'warn' | 'error';
  text: string;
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
  /** Failures of the storage, the type service and the history. The console shows them. */
  notices = $state<Notice[]>([]);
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
  // Changes to the project
  //
  // The store does not change a body itself. Each method calls a command of
  // the Modeling context, and keeps the new project when the command is
  // accepted. A rejected command leaves the project unchanged.
  // -------------------------------------------------------------------------

  /** Keep the new project. Replace only the definitions that changed,
   * so the reactive state of the other definitions stays the same. */
  private commit(next: Project, structural = true): boolean {
    if (next === this.project) return false;
    const defs = this.project.definitions;
    for (const [id, def] of Object.entries(next.definitions)) {
      if (defs[id] !== def) defs[id] = def;
    }
    for (const id of Object.keys(defs)) {
      if (!(id in next.definitions)) delete defs[id];
    }
    if (structural) this.touch();
    return true;
  }

  /** Run a command on the open definition. True when the command was accepted. */
  private run(
    command: (project: Project, defId: DefinitionId) => Result<Project, DomainError>,
    structural = true,
  ): boolean {
    const result = command(this.project, this.currentDefId);
    if (!result.ok) return false;
    this.commit(result.value, structural);
    return true;
  }

  private addNodeToCurrent(node: GraphNode): NodeId | undefined {
    return this.run((project, defId) => addNode(project, defId, node))
      ? node.id
      : undefined;
  }

  /** Recursion is allowed: a definition may call itself, directly or through
   * others. A recursive definition sometimes needs an explicit `returnType`
   * for tsc to type it — see `setDefinitionReturnType`. */
  addCallNode(defId: DefinitionId, x: number, y: number): NodeId | undefined {
    return this.addNodeToCurrent({ id: newNodeId(), kind: 'call', defId, x, y });
  }

  addFnRefNode(defId: DefinitionId, x: number, y: number): NodeId | undefined {
    return this.addNodeToCurrent({ id: newNodeId(), kind: 'fnref', defId, x, y });
  }

  addLiteralNode(
    type: LiteralType,
    value: unknown,
    x: number,
    y: number,
  ): NodeId | undefined {
    return this.addNodeToCurrent({
      id: newNodeId(),
      kind: 'literal',
      literalType: type,
      literalValue: value,
      x,
      y,
    });
  }

  /** Rejected in the entry definition: the entry has no input node. */
  addInputNode(
    name: string,
    declaredType: string,
    x: number,
    y: number,
  ): NodeId | undefined {
    const body = this.currentBody();
    const portName = body ? uniqueInputName(body, name) : sanitizeIdentifier(name);
    return this.addNodeToCurrent({
      id: newNodeId(),
      kind: 'input',
      portName,
      declaredType,
      x,
      y,
    });
  }

  /** Rejected when the body has an output node already. */
  addOutputNode(x: number, y: number): NodeId | undefined {
    return this.addNodeToCurrent({ id: newNodeId(), kind: 'output', x, y });
  }

  moveNode(id: NodeId, x: number, y: number) {
    // Position changes don't affect semantics — no touch() (avoids
    // re-typechecking on every drag frame). Persisted on next structural
    // change or via explicit persist.
    this.run((project, defId) => moveNode(project, defId, id, { x, y }), false);
  }

  updateLiteral(id: NodeId, type: LiteralType, value: unknown) {
    this.run((project, defId) => updateLiteral(project, defId, id, { type, value }));
  }

  updateInputNode(id: NodeId, name: string, declaredType: string) {
    this.run((project, defId) =>
      updateInputNode(project, defId, id, { name, declaredType }),
    );
  }

  /** Structural validation + edge swap on the target port. Returns the new
   * edge id, or undefined if rejected. */
  connect(
    from: { node: NodeId; port: PortId },
    to: { node: NodeId; port: PortId },
  ): EdgeId | undefined {
    const edge = { id: newEdgeId(), from: { ...from }, to: { ...to } };
    const accepted = this.run((project, defId) =>
      connect(project, this.liveIndex, defId, edge),
    );
    return accepted ? edge.id : undefined;
  }

  /** Unknown ids are ignored. True when something was deleted. */
  deleteEdges(ids: EdgeId[]): boolean {
    const body = this.currentBody();
    const known = ids.filter((id) => body?.edges.some((e) => e.id === id));
    if (known.length === 0) return false;
    return this.run((project, defId) => removeEdges(project, defId, known));
  }

  /** Unknown ids are ignored. True when something was deleted. */
  deleteNodes(ids: NodeId[]): boolean {
    const body = this.currentBody();
    const known = ids.filter((id) => body?.nodes.some((n) => n.id === id));
    if (known.length === 0) return false;
    const done = this.run((project, defId) => removeNodes(project, defId, known));
    if (done) this.selection = { nodes: [], edges: [] };
    return done;
  }

  private currentBody(): GraphBody | undefined {
    const def = this.project.definitions[this.currentDefId];
    return def?.kind === 'graph' ? def.body : undefined;
  }

  // -------------------------------------------------------------------------
  // Definition management
  // -------------------------------------------------------------------------

  /** Create a new empty reusable graph definition (with one input + output). */
  createGraphDefinition(baseName = 'myFunction'): DefinitionId {
    const id = newDefinitionId();
    const def: GraphDefinition = {
      id,
      kind: 'graph',
      name: uniqueDefinitionName(this.liveIndex, baseName),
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
    this.run((project) => addDefinition(project, def));
    return id;
  }

  /** Create a user code definition (the escape hatch). */
  createCodeDefinition(baseName = 'myCode'): DefinitionId {
    const id = newDefinitionId();
    const name = uniqueDefinitionName(this.liveIndex, baseName);
    this.run((project) =>
      addDefinition(project, {
        id,
        kind: 'code',
        name,
        origin: 'user',
        category: 'Project',
        code: `export function ${name}(x: number): number {\n  return x;\n}\n`,
      }),
    );
    return id;
  }

  /** Set (or clear, with an empty string) a graph definition's return type
   * annotation. Recursive definitions may need one: tsc will not infer the
   * return type of a function referenced in its own return expression. */
  setDefinitionReturnType(id: DefinitionId, returnType: string) {
    this.run((project) => setReturnType(project, id, returnType));
  }

  updateCodeDefinition(id: DefinitionId, code: string) {
    this.run((project) => updateCode(project, id, code));
  }

  /** The entry stays `main` — the worker invokes it by that name. */
  renameDefinition(id: DefinitionId, name: string) {
    this.run((project) => renameDefinition(project, this.liveIndex, id, name));
  }

  /** Refuses when instances of the definition exist anywhere. */
  deleteDefinition(id: DefinitionId): boolean {
    if (!this.run((project) => deleteDefinition(project, id))) return false;
    this.viewStack = this.viewStack.filter((d) => d !== id);
    if (this.viewStack.length === 0) this.viewStack = [this.project.entryDefId];
    return true;
  }

  /** Replace the whole project (import / load from storage).
   * A project that breaks a rule is rejected and the store stays as it is. */
  loadProject(project: Project): Result<Project, DomainError> {
    const checked = validateProject(project);
    if (!checked.ok) return checked;
    this.project = project;
    this.viewStack = [project.entryDefId];
    this.selection = { nodes: [], edges: [] };
    this.debug = emptyDebug();
    this.replayProject = null;
    this.replayRunId = null;
    this.touch();
    return checked;
  }

  // -------------------------------------------------------------------------
  // Debug/run helpers (used by orchestrator + replay controller)
  // -------------------------------------------------------------------------

  setNotice(key: string, level: Notice['level'], text: string) {
    this.notices = [...this.notices.filter((n) => n.key !== key), { key, level, text }];
  }

  clearNotice(key: string) {
    if (this.notices.some((n) => n.key === key)) {
      this.notices = this.notices.filter((n) => n.key !== key);
    }
  }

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
