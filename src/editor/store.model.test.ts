/**
 * Model-based test of the project store.
 *
 * The plain model below follows `spec/model.qnt`: the same commands, the same
 * preconditions and the same invariant names. fast-check runs random command
 * sequences on the model and on the real store. After each command, the two
 * must be equal. See ADR 0001 ("Link to the code").
 *
 * How the specification maps to the store:
 *
 * | Specification            | Store                                                    |
 * |--------------------------|----------------------------------------------------------|
 * | definition id (0, 1, 2)  | a definition id chosen by the store (`defs` map below)   |
 * | node id (0 to 3)         | a node id chosen by the store (`nodes` map below)        |
 * | node kind                | `addCallNode`, `addLiteralNode`, `addInputNode`, ...     |
 * | call node ports a and b  | the callee `lib.add`, which has the ports `a` and `b`    |
 * | edge, by (dst, port)     | an edge id; the test finds it by its target port         |
 * | `removeEdge(d, dst, p)`  | `deleteEdges([id of the edge on that target port])`      |
 *
 * Preconditions that the store does not have:
 * - A fresh node id or definition id. The store makes its own ids,
 *   so the test skips a command whose id is not fresh.
 * - A free definition name. The store gives a used name a number.
 *   The test runs this case on the `addDefinition` command of Modeling.
 * - An existing definition. The test cannot address a definition that does not exist.
 * A skipped command is counted, and the test checks that few commands are skipped.
 */

import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  addDefinition,
  projectViolations,
  type GraphDefinition,
  type Project,
} from '@codeblocks/core/modeling';
import { check } from '@codeblocks/core/testing';
import { ProjectStore } from './store.svelte';

// ---------------------------------------------------------------------------
// The model: a copy of spec/model.qnt in plain TypeScript
// ---------------------------------------------------------------------------

type Kind = 'call' | 'literal' | 'input' | 'output' | 'fnref';
interface MEdge {
  src: number;
  dst: number;
  port: string;
}
interface MDef {
  name: string;
  isGraph: boolean;
  nodes: Map<number, Kind>;
  edges: MEdge[];
}
type Model = Map<number, MDef>;

const ENTRY = 0;
const NODE_IDS = [0, 1, 2, 3];
const NAMES = ['main', 'f', 'g'];
const KINDS: Kind[] = ['call', 'literal', 'input', 'output', 'fnref'];
const PORTS = ['a', 'b', 'in'];

function initModel(): Model {
  return new Map([[ENTRY, { name: 'main', isGraph: true, nodes: new Map(), edges: [] }]]);
}

function cloneModel(m: Model): Model {
  return new Map(
    [...m].map(([d, def]) => [
      d,
      { ...def, nodes: new Map(def.nodes), edges: def.edges.map((e) => ({ ...e })) },
    ]),
  );
}

const inputPorts = (kind: Kind): string[] =>
  kind === 'call' ? ['a', 'b'] : kind === 'output' ? ['in'] : [];
const hasOutputPort = (kind: Kind): boolean => kind !== 'output';

function reachable(edges: MEdge[], src: number): Set<number> {
  const found = new Set<number>();
  const stack = [src];
  while (stack.length) {
    const cur = stack.pop()!;
    for (const e of edges) {
      if (e.src === cur && !found.has(e.dst)) {
        found.add(e.dst);
        stack.push(e.dst);
      }
    }
  }
  return found;
}

const nodesOfKind = (def: MDef, kind: Kind): number[] =>
  [...def.nodes].filter(([, k]) => k === kind).map(([n]) => n);

function connectOk(def: MDef, src: number, dst: number, port: string): boolean {
  const s = def.nodes.get(src);
  const t = def.nodes.get(dst);
  if (s === undefined || t === undefined || src === dst) return false;
  return (
    hasOutputPort(s) &&
    inputPorts(t).includes(port) &&
    !reachable(def.edges, dst).has(src)
  );
}

/** A command returns the next model, or null when a precondition fails. */
function graphDef(m: Model, d: number): MDef | null {
  const def = m.get(d);
  return def?.isGraph ? def : null;
}

function mAddNode(m: Model, d: number, n: number, kind: Kind): Model | null {
  const def = graphDef(m, d);
  if (!def || def.nodes.has(n)) return null;
  if (kind === 'output' && nodesOfKind(def, 'output').length > 0) return null;
  if (kind === 'input' && d === ENTRY) return null;
  const next = cloneModel(m);
  next.get(d)!.nodes.set(n, kind);
  return next;
}

function mConnect(m: Model, d: number, e: MEdge): Model | null {
  const def = graphDef(m, d);
  if (!def || !connectOk(def, e.src, e.dst, e.port)) return null;
  const next = cloneModel(m);
  const changed = next.get(d)!;
  changed.edges = changed.edges.filter((x) => !(x.dst === e.dst && x.port === e.port));
  changed.edges.push({ ...e });
  return next;
}

function mRemoveNode(m: Model, d: number, n: number): Model | null {
  const def = graphDef(m, d);
  if (!def || !def.nodes.has(n)) return null;
  const next = cloneModel(m);
  const changed = next.get(d)!;
  changed.nodes.delete(n);
  changed.edges = changed.edges.filter((e) => e.src !== n && e.dst !== n);
  return next;
}

function mRemoveEdge(m: Model, d: number, dst: number, port: string): Model | null {
  const def = graphDef(m, d);
  if (!def || !def.edges.some((e) => e.dst === dst && e.port === port)) return null;
  const next = cloneModel(m);
  const changed = next.get(d)!;
  changed.edges = changed.edges.filter((e) => !(e.dst === dst && e.port === port));
  return next;
}

function mAddDefinition(
  m: Model,
  d: number,
  name: string,
  isGraph: boolean,
): Model | null {
  if (m.has(d) || [...m.values()].some((def) => def.name === name)) return null;
  const next = cloneModel(m);
  const nodes = new Map<number, Kind>(
    isGraph
      ? [
          [0, 'input'],
          [1, 'output'],
        ]
      : [],
  );
  next.set(d, { name, isGraph, nodes, edges: [] });
  return next;
}

/** The invariants of the specification, with the same names. */
const invariants: Record<string, (m: Model) => boolean> = {
  uniqueNames: (m) => new Set([...m.values()].map((d) => d.name)).size === m.size,
  entryIsMain: (m) => {
    const entry = m.get(ENTRY);
    return (
      !!entry &&
      entry.name === 'main' &&
      entry.isGraph &&
      nodesOfKind(entry, 'input').length === 0
    );
  },
  acyclic: (m) =>
    [...m.values()].every((def) =>
      [...def.nodes.keys()].every((n) => !reachable(def.edges, n).has(n)),
    ),
  oneEdgePerInputPort: (m) =>
    [...m.values()].every((def) => {
      const targets = def.edges.map((e) => `${e.dst}/${e.port}`);
      return new Set(targets).size === targets.length;
    }),
  atMostOneOutput: (m) =>
    [...m.values()].every((def) => nodesOfKind(def, 'output').length <= 1),
  edgesWellFormed: (m) =>
    [...m.values()].every((def) =>
      def.edges.every((e) => {
        const s = def.nodes.get(e.src);
        const t = def.nodes.get(e.dst);
        return (
          s !== undefined &&
          t !== undefined &&
          hasOutputPort(s) &&
          inputPorts(t).includes(e.port)
        );
      }),
    ),
  codeHasNoBody: (m) =>
    [...m.values()].every(
      (def) => def.isGraph || (def.nodes.size === 0 && def.edges.length === 0),
    ),
};

// ---------------------------------------------------------------------------
// The real store, seen through the abstractions of the specification
// ---------------------------------------------------------------------------

const EMPTY_MAIN: Project = {
  name: 'model',
  entryDefId: 'def_main',
  definitions: {
    def_main: {
      id: 'def_main',
      kind: 'graph',
      name: 'main',
      origin: 'user',
      body: { nodes: [], edges: [] },
    },
  },
};

const stats = { skipped: 0, run: 0, maxEdges: 0, maxDefs: 0 };

class Real {
  readonly store = new ProjectStore();
  /** specification definition id -> store definition id */
  readonly defs = new Map<number, string>([[ENTRY, 'def_main']]);
  /** `${specification definition id}:${specification node id}` -> store node id */
  readonly nodes = new Map<string, string>();

  constructor() {
    this.store.loadProject(structuredClone(EMPTY_MAIN));
  }

  open(d: number): void {
    this.store.setViewStack([this.defs.get(d)!]);
  }

  nodeId(d: number, n: number): string {
    return this.nodes.get(`${d}:${n}`) ?? 'missing';
  }

  graph(d: number): GraphDefinition | null {
    const def = this.store.project.definitions[this.defs.get(d)!];
    return def?.kind === 'graph' ? def : null;
  }

  /** The store project, in the terms of the specification. */
  view(): Model {
    const out: Model = new Map();
    for (const [d, id] of this.defs) {
      const def = this.store.project.definitions[id];
      if (!def) continue;
      out.set(d, this.viewOf(d, def));
    }
    return out;
  }

  private viewOf(d: number, def: Project['definitions'][string]): MDef {
    if (def.kind === 'code') {
      return { name: def.name, isGraph: false, nodes: new Map(), edges: [] };
    }
    const back = new Map<string, number>();
    for (const [key, real] of this.nodes) {
      const [dd, n] = key.split(':').map(Number);
      if (dd === d) back.set(real, n);
    }
    const spec = (real: string): number => back.get(real) ?? -1;
    return {
      name: def.name,
      isGraph: true,
      nodes: new Map(def.body.nodes.map((x) => [spec(x.id), x.kind])),
      edges: def.body.edges.map((e) => ({
        src: spec(e.from.node),
        dst: spec(e.to.node),
        port: e.to.port,
      })),
    };
  }
}

const sorted = (m: Model) =>
  [...m]
    .sort(([a], [b]) => a - b)
    .map(([d, def]) => ({
      d,
      name: def.name,
      isGraph: def.isGraph,
      nodes: [...def.nodes].sort(([a], [b]) => a - b),
      edges: def.edges.map((e) => `${e.src}>${e.dst}.${e.port}`).sort(),
    }));

/** Check one command: the model and the store must agree on accept or reject, and on the state. */
function verify(
  model: Model,
  expected: Model | null,
  real: Real,
  accepted: boolean,
): void {
  expect(accepted, 'the model and the store disagree on the precondition').toBe(
    expected !== null,
  );
  const next = expected ?? model;
  for (const [name, holds] of Object.entries(invariants)) {
    expect(holds(next), `the model breaks ${name}`).toBe(true);
  }
  expect(projectViolations(real.store.project), 'the store breaks a rule').toEqual([]);
  expect(Object.keys(real.store.project.definitions)).toHaveLength(next.size);
  expect(sorted(real.view())).toEqual(sorted(next));
  stats.run++;
  stats.maxDefs = Math.max(stats.maxDefs, next.size);
  for (const def of next.values())
    stats.maxEdges = Math.max(stats.maxEdges, def.edges.length);
}

// ---------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------

interface State {
  model: Model;
}
type Cmd = fc.Command<State, Real>;

const snapshot = (r: Real) => JSON.stringify(r.store.project);

class AddNode implements Cmd {
  constructor(
    readonly d: number,
    readonly n: number,
    readonly kind: Kind,
  ) {}
  check = () => true;
  run(s: State, r: Real): void {
    if (!s.model.has(this.d) || s.model.get(this.d)!.nodes.has(this.n)) {
      stats.skipped++; // no definition to open, or the id is not fresh
      return;
    }
    const expected = mAddNode(s.model, this.d, this.n, this.kind);
    const before = snapshot(r);
    r.open(this.d);
    const id = this.add(r.store);
    if (id) r.nodes.set(`${this.d}:${this.n}`, id);
    else expect(snapshot(r), 'a rejected command changed the store').toBe(before);
    verify(s.model, expected, r, id !== undefined);
    if (expected) s.model = expected;
  }
  private add(store: ProjectStore): string | undefined {
    switch (this.kind) {
      case 'call':
        return store.addCallNode('lib.add', 0, 0);
      case 'fnref':
        return store.addFnRefNode('lib.add', 0, 0);
      case 'literal':
        return store.addLiteralNode('number', 1, 0, 0);
      case 'input':
        return store.addInputNode('x', 'number', 0, 0);
      case 'output':
        return store.addOutputNode(0, 0);
    }
  }
  toString = () => `addNode(${this.d}, ${this.n}, ${this.kind})`;
}

class Connect implements Cmd {
  constructor(
    readonly d: number,
    readonly src: number,
    readonly dst: number,
    readonly port: string,
  ) {}
  check = () => true;
  run(s: State, r: Real): void {
    if (!s.model.has(this.d)) {
      stats.skipped++;
      return;
    }
    const expected = mConnect(s.model, this.d, {
      src: this.src,
      dst: this.dst,
      port: this.port,
    });
    const before = snapshot(r);
    r.open(this.d);
    const id = r.store.connect(
      { node: r.nodeId(this.d, this.src), port: 'out' },
      { node: r.nodeId(this.d, this.dst), port: this.port },
    );
    if (id === undefined)
      expect(snapshot(r), 'a rejected command changed the store').toBe(before);
    verify(s.model, expected, r, id !== undefined);
    if (expected) s.model = expected;
  }
  toString = () => `connect(${this.d}, ${this.src}, ${this.dst}, ${this.port})`;
}

class RemoveNode implements Cmd {
  constructor(
    readonly d: number,
    readonly n: number,
  ) {}
  check = () => true;
  run(s: State, r: Real): void {
    if (!s.model.has(this.d)) {
      stats.skipped++;
      return;
    }
    const expected = mRemoveNode(s.model, this.d, this.n);
    const before = snapshot(r);
    r.open(this.d);
    const done = r.store.deleteNodes([r.nodeId(this.d, this.n)]);
    if (!done) expect(snapshot(r), 'a rejected command changed the store').toBe(before);
    verify(s.model, expected, r, done);
    if (expected) {
      r.nodes.delete(`${this.d}:${this.n}`);
      s.model = expected;
    }
  }
  toString = () => `removeNode(${this.d}, ${this.n})`;
}

class RemoveEdge implements Cmd {
  constructor(
    readonly d: number,
    readonly dst: number,
    readonly port: string,
  ) {}
  check = () => true;
  run(s: State, r: Real): void {
    if (!s.model.has(this.d)) {
      stats.skipped++;
      return;
    }
    const expected = mRemoveEdge(s.model, this.d, this.dst, this.port);
    const before = snapshot(r);
    r.open(this.d);
    const target = r.nodeId(this.d, this.dst);
    const edge = r
      .graph(this.d)
      ?.body.edges.find((e) => e.to.node === target && e.to.port === this.port);
    const done = r.store.deleteEdges([edge?.id ?? 'missing']);
    if (!done) expect(snapshot(r), 'a rejected command changed the store').toBe(before);
    verify(s.model, expected, r, done);
    if (expected) s.model = expected;
  }
  toString = () => `removeEdge(${this.d}, ${this.dst}, ${this.port})`;
}

class AddDefinition implements Cmd {
  constructor(
    readonly d: number,
    readonly name: string,
    readonly isGraph: boolean,
  ) {}
  check = () => true;
  run(s: State, r: Real): void {
    if (s.model.has(this.d)) {
      stats.skipped++; // the id is not fresh
      return;
    }
    const expected = mAddDefinition(s.model, this.d, this.name, this.isGraph);
    if (!expected) return this.rejectUsedName(s.model, r);
    const id = this.isGraph
      ? r.store.createGraphDefinition(this.name)
      : r.store.createCodeDefinition(this.name);
    r.defs.set(this.d, id);
    const def = r.graph(this.d);
    if (def) {
      r.nodes.set(`${this.d}:0`, def.body.nodes.find((n) => n.kind === 'input')!.id);
      r.nodes.set(`${this.d}:1`, def.body.nodes.find((n) => n.kind === 'output')!.id);
    }
    verify(s.model, expected, r, true);
    s.model = expected;
  }
  /** The store gives a used name a number, so the rejection is that of the Modeling command. */
  private rejectUsedName(model: Model, r: Real): void {
    const before = snapshot(r);
    const result = addDefinition(r.store.project, {
      id: 'def_clash',
      kind: 'code',
      name: this.name,
      origin: 'user',
      code: '',
    });
    expect(result.ok).toBe(false);
    expect(snapshot(r)).toBe(before);
    verify(model, null, r, false);
  }
  toString = () => `addDefinition(${this.d}, ${this.name}, ${this.isGraph})`;
}

// The entry comes more often, because the other definitions exist only after addDefinition.
const d = fc.constantFrom(0, 0, 0, 1, 1, 2);
const n = fc.constantFrom(...NODE_IDS);
// The weights favor commands that build graphs. A uniform choice rarely builds
// a body with three edges, because an edge needs two nodes with the right ports.
const weighted = { call: 3, literal: 2, input: 1, output: 1, fnref: 1 };
const kind = fc.constantFrom(...KINDS.flatMap((k) => Array<Kind>(weighted[k]).fill(k)));
const addNode = fc.tuple(d, n, kind).map(([a, b, c]) => new AddNode(a, b, c));
const connectEdge = fc
  .tuple(d, n, n, fc.constantFrom(...PORTS))
  .map(([a, b, c, e]) => new Connect(a, b, c, e));
const commands = [
  addNode,
  addNode,
  addNode,
  connectEdge,
  connectEdge,
  connectEdge,
  connectEdge,
  fc.tuple(d, n).map(([a, b]) => new RemoveNode(a, b)),
  fc.tuple(d, n, fc.constantFrom(...PORTS)).map(([a, b, c]) => new RemoveEdge(a, b, c)),
  fc
    .tuple(d, fc.constantFrom(...NAMES), fc.boolean())
    .map(([a, b, c]) => new AddDefinition(a, b, c)),
];

describe('ProjectStore against the model of spec/model.qnt', () => {
  it('agrees with the model after each command', () => {
    check(
      fc.property(fc.commands(commands, { maxCommands: 60, size: 'max' }), (cmds) => {
        fc.modelRun(() => ({ model: { model: initModel() }, real: new Real() }), cmds);
      }),
      300,
    );
  });

  it('reaches rich states, as the coverage checks of the specification do', () => {
    // Like noBodyWithThreeEdges and noThreeDefinitions in spec/model.qnt.
    expect(stats.maxEdges).toBeGreaterThanOrEqual(3);
    expect(stats.maxDefs).toBe(3);
    // Most commands must run. A command is skipped only for the reasons in the header.
    expect(stats.skipped / (stats.skipped + stats.run)).toBeLessThan(0.6);
  });
});
