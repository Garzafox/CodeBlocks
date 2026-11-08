/**
 * Property-based tests for the aggregate commands (ADR 0004).
 *
 * A random sequence of commands runs on a valid project.
 * After each command, the tests check that:
 *   - the input project did not change (the commands are pure),
 *   - a rejected command gives no new project,
 *   - an accepted command gives a project that breaks no rule.
 * Other properties check one rule each, against a separate oracle.
 */

import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { libraryDefinitions } from '../library';
import { check } from '../testing/property';
import { fibonacciProject } from './examples';
import {
  addNode,
  connect,
  moveNode,
  removeEdges,
  removeNodes,
  setReturnType,
  updateInputNode,
  updateLiteral,
} from './graph-commands';
import { hasCycle, projectViolations } from './invariants';
import { nodePorts } from './ports';
import {
  addDefinition,
  deleteDefinition,
  renameDefinition,
  updateCode,
} from './project-commands';
import type { Result } from './result';
import { seedProject } from './seed';
import { serializeProject } from './serialize';
// The loader lives in src/schemas. This test checks that it runs the invariants.
import { parseProjectJson as deserializeProject } from '../schemas';
import type { DomainError } from './errors';
import type {
  Definition,
  DefinitionIndex,
  GraphBody,
  GraphDefinition,
  GraphNode,
  NodeKind,
  Project,
} from './types';

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function emptyMain(): Project {
  const main: GraphDefinition = {
    id: 'def_main',
    kind: 'graph',
    name: 'main',
    origin: 'user',
    body: { nodes: [], edges: [] },
  };
  return { name: 'empty', entryDefId: 'def_main', definitions: { def_main: main } };
}

const builders = {
  empty: emptyMain,
  seed: seedProject,
  fibonacci: fibonacciProject,
};
type StartName = keyof typeof builders;
const startNames = Object.keys(builders) as StartName[];
const starts: Project[] = startNames.map((k) => builders[k]());

function indexFor(project: Project): DefinitionIndex {
  return {
    get: (id) => project.definitions[id] ?? libraryDefinitions.find((d) => d.id === id),
    all: () => [...Object.values(project.definitions), ...libraryDefinitions],
  };
}

function graphs(project: Project): GraphDefinition[] {
  return Object.values(project.definitions).filter(
    (d): d is GraphDefinition => d.kind === 'graph',
  );
}

const pickFrom = <T>(list: T[], n: number): T | undefined =>
  list.length ? list[n % list.length] : undefined;

// ---------------------------------------------------------------------------
// Random commands
// ---------------------------------------------------------------------------

const KINDS: NodeKind[] = ['call', 'literal', 'input', 'output', 'fnref'];
const NAMES = ['f', 'g', 'main', 'add', 'x', 'bad name', 'f2'];
const n = fc.nat(60);

type Cmd =
  | { t: 'addNode'; d: number; kind: NodeKind; callee: number; name: number }
  | { t: 'connect'; d: number; src: number; dst: number; port: number }
  | { t: 'removeNode'; d: number; n: number }
  | { t: 'removeEdge'; d: number; e: number }
  | { t: 'edit'; d: number; n: number; name: number }
  | { t: 'addDef'; graph: boolean; name: number }
  | { t: 'rename'; d: number; name: number }
  | { t: 'deleteDef'; d: number }
  | { t: 'returnType'; d: number; s: number };

const cmdArb: fc.Arbitrary<Cmd> = fc.oneof(
  {
    weight: 6,
    arbitrary: fc.record({
      t: fc.constant('addNode' as const),
      d: n,
      kind: fc.constantFrom(...KINDS),
      callee: n,
      name: n,
    }),
  },
  {
    weight: 8,
    arbitrary: fc.record({
      t: fc.constant('connect' as const),
      d: n,
      src: n,
      dst: n,
      port: n,
    }),
  },
  { weight: 2, arbitrary: fc.record({ t: fc.constant('removeNode' as const), d: n, n }) },
  {
    weight: 2,
    arbitrary: fc.record({ t: fc.constant('removeEdge' as const), d: n, e: n }),
  },
  {
    weight: 2,
    arbitrary: fc.record({ t: fc.constant('edit' as const), d: n, n, name: n }),
  },
  {
    weight: 2,
    arbitrary: fc.record({
      t: fc.constant('addDef' as const),
      graph: fc.boolean(),
      name: n,
    }),
  },
  {
    weight: 2,
    arbitrary: fc.record({ t: fc.constant('rename' as const), d: n, name: n }),
  },
  { weight: 1, arbitrary: fc.record({ t: fc.constant('deleteDef' as const), d: n }) },
  {
    weight: 1,
    arbitrary: fc.record({ t: fc.constant('returnType' as const), d: n, s: n }),
  },
);

type Edit = Result<Project, DomainError>;

class Run {
  private counter = 0;
  fresh(prefix: string): string {
    return `${prefix}_${this.counter++}`;
  }

  /** The definition and body a command points at. A bad pick gives an id that does not exist. */
  private target(project: Project, d: number): string {
    return pickFrom(Object.keys(project.definitions).sort(), d) ?? 'missing';
  }

  private body(project: Project, defId: string): GraphBody | undefined {
    const def = project.definitions[defId];
    return def?.kind === 'graph' ? def.body : undefined;
  }

  private edgeId(project: Project, defId: string, k: number): string {
    // Each 5th pick is an id that does not exist.
    if (k % 5 === 0) return 'missing';
    return pickFrom(this.body(project, defId)?.edges ?? [], k)?.id ?? 'missing';
  }

  private nodeId(project: Project, defId: string, k: number): string {
    // Each 7th pick is an id that does not exist.
    if (k % 7 === 0) return 'missing';
    return pickFrom(this.body(project, defId)?.nodes ?? [], k)?.id ?? 'missing';
  }

  apply(project: Project, cmd: Cmd): Edit {
    const defId = 'd' in cmd ? this.target(project, cmd.d) : '';
    switch (cmd.t) {
      case 'addDef':
        return addDefinition(project, this.newDefinition(cmd));
      case 'rename':
        return renameDefinition(
          project,
          indexFor(project),
          defId,
          NAMES[cmd.name % NAMES.length],
        );
      case 'deleteDef':
        return deleteDefinition(project, defId);
      case 'returnType':
        return setReturnType(project, defId, ['', ' number ', 'string'][cmd.s % 3]);
      default:
        return this.applyToBody(project, defId, cmd);
    }
  }

  private applyToBody(
    project: Project,
    defId: string,
    cmd: Extract<
      Cmd,
      { t: 'addNode' | 'connect' | 'removeNode' | 'removeEdge' | 'edit' }
    >,
  ): Edit {
    switch (cmd.t) {
      case 'addNode':
        return addNode(project, defId, this.newNode(project, cmd));
      case 'connect':
        return connect(
          project,
          indexFor(project),
          defId,
          this.newEdge(project, defId, cmd),
        );
      case 'removeNode':
        return removeNodes(project, defId, [this.nodeId(project, defId, cmd.n)]);
      case 'removeEdge':
        return removeEdges(project, defId, [this.edgeId(project, defId, cmd.e)]);
      case 'edit':
        return this.edit(project, defId, cmd);
    }
  }

  private edit(project: Project, defId: string, cmd: Extract<Cmd, { t: 'edit' }>): Edit {
    const id = this.nodeId(project, defId, cmd.n);
    const name = NAMES[cmd.name % NAMES.length];
    switch (cmd.name % 4) {
      case 0:
        return moveNode(project, defId, id, { x: cmd.name, y: cmd.n });
      case 1:
        return updateLiteral(project, defId, id, { type: 'number', value: cmd.name });
      case 2:
        return updateInputNode(project, defId, id, { name, declaredType: 'number' });
      default:
        return updateCode(project, defId, `export function f() { return ${cmd.n}; }`);
    }
  }

  private newNode(project: Project, cmd: Extract<Cmd, { t: 'addNode' }>): GraphNode {
    const callee = pickFrom(indexFor(project).all(), cmd.callee);
    const node: GraphNode = {
      id: this.fresh('n'),
      kind: cmd.kind,
      x: cmd.name,
      y: cmd.d,
    };
    if (cmd.kind === 'call' || cmd.kind === 'fnref') node.defId = callee?.id;
    if (cmd.kind === 'input') node.portName = NAMES[cmd.name % NAMES.length];
    return node;
  }

  private newEdge(project: Project, defId: string, cmd: Extract<Cmd, { t: 'connect' }>) {
    const src = this.nodeId(project, defId, cmd.src);
    const body = this.body(project, defId);
    const dst = this.nodeId(project, defId, cmd.dst);
    const dstNode = body?.nodes.find((x) => x.id === dst);
    const ports = dstNode
      ? nodePorts(dstNode, indexFor(project)).inputs.map((p) => p.id)
      : [];
    const port = pickFrom([...ports, 'nope'], cmd.port) ?? 'nope';
    return {
      id: this.fresh('e'),
      from: { node: src, port: cmd.port % 11 === 0 ? 'nope' : 'out' },
      to: { node: dst, port },
    };
  }

  private newDefinition(cmd: Extract<Cmd, { t: 'addDef' }>): Definition {
    const id = this.fresh('def');
    const name = NAMES[cmd.name % NAMES.length];
    const base = { id, name, origin: 'user' as const };
    return cmd.graph
      ? { ...base, kind: 'graph', body: { nodes: [], edges: [] } }
      : { ...base, kind: 'code', code: `export function ${name}() {}` };
  }
}

/** Run one command. Check that the commands are pure and keep the rules. */
function step(run: Run, project: Project, cmd: Cmd): Project {
  const before = JSON.stringify(project);
  const result = run.apply(project, cmd);
  expect(JSON.stringify(project), 'the input project changed').toBe(before);
  if (!result.ok) return project; // a rejected command: the caller keeps the old project
  expect(projectViolations(result.value)).toEqual([]);
  return result.value;
}

// The name keeps the printed counterexample short.
const startArb = fc.constantFrom(...startNames);
const sequenceArb = fc.array(cmdArb, { maxLength: 40 });

// ---------------------------------------------------------------------------
// All rules, after any sequence of commands
// ---------------------------------------------------------------------------

describe('the start projects', () => {
  it.each(starts.map((p) => [p.name, p] as const))('%s breaks no rule', (_n, p) => {
    expect(projectViolations(p)).toEqual([]);
  });
});

describe('any command sequence', () => {
  it('keeps every rule of the project and of the graph definitions', () => {
    check(
      fc.property(startArb, sequenceArb, (start, cmds) => {
        const run = new Run();
        let project = builders[start]();
        for (const cmd of cmds) project = step(run, project, cmd);
      }),
      300,
    );
  });
});

// ---------------------------------------------------------------------------
// One rule each
// ---------------------------------------------------------------------------

/** Oracle for connect: independent of the production code. */
function reaches(body: GraphBody, from: string, to: string): boolean {
  const seen = new Set<string>();
  const stack = [from];
  while (stack.length) {
    const id = stack.pop()!;
    if (id === to) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    for (const e of body.edges) if (e.from.node === id) stack.push(e.to.node);
  }
  return false;
}

/** A random project: the result of a command sequence on a start project. */
const projectArb = fc.tuple(startArb, sequenceArb).map(([start, cmds]) => {
  const run = new Run();
  return cmds.reduce((p, cmd) => step(run, p, cmd), builders[start]());
});

describe('acyclic and oneEdgePerInputPort: connect', () => {
  it('accepts an edge exactly when the ports exist and no cycle appears', () => {
    check(
      fc.property(projectArb, n, n, n, (project, a, b, k) => {
        const def = pickFrom(graphs(project), k);
        if (!def || def.body.nodes.length === 0) return;
        const src = pickFrom(def.body.nodes, a)!;
        const dst = pickFrom(def.body.nodes, b)!;
        const index = indexFor(project);
        const ports = nodePorts(dst, index).inputs;
        const port = pickFrom(ports, k)?.id ?? 'in';
        const edge = {
          id: 'e_new',
          from: { node: src.id, port: 'out' },
          to: { node: dst.id, port },
        };

        const expected =
          src.id !== dst.id &&
          src.kind !== 'output' &&
          ports.some((p) => p.id === port) &&
          !reaches(def.body, dst.id, src.id);
        const result = connect(project, index, def.id, edge);

        expect(result.ok).toBe(expected);
        if (!result.ok) return;
        const next = result.value.definitions[def.id] as GraphDefinition;
        const onTarget = next.body.edges.filter(
          (e) => e.to.node === dst.id && e.to.port === port,
        );
        expect(onTarget).toEqual([edge]); // one edge per input port, and it is the new one
        const replaced = def.body.edges.some(
          (e) => e.to.node === dst.id && e.to.port === port,
        );
        expect(next.body.edges).toHaveLength(def.body.edges.length + (replaced ? 0 : 1));
        expect(hasCycle(next.body)).toBe(false);
      }),
    );
  });

  it('rejects a self edge and an edge that closes a loop', () => {
    const project = fibonacciProject();
    const def = project.definitions['def_fib'] as GraphDefinition;
    const index = indexFor(project);
    const loop = connect(project, index, def.id, {
      id: 'e_loop',
      from: { node: 'n_add', port: 'out' },
      to: { node: 'n_sub1', port: 'a' },
    });
    expect(loop.ok ? null : loop.error.detail).toBe('cycle');
    const self = connect(project, index, def.id, {
      id: 'e_self',
      from: { node: 'n_add', port: 'out' },
      to: { node: 'n_add', port: 'a' },
    });
    expect(self.ok ? null : self.error.detail).toBe('self');
  });
});

describe('atMostOneOutput and entryIsMain: addNode', () => {
  it('rejects a second output node', () => {
    check(
      fc.property(projectArb, n, (project, k) => {
        const def = pickFrom(graphs(project), k);
        if (!def) return;
        const hasOutput = def.body.nodes.some((x) => x.kind === 'output');
        const result = addNode(project, def.id, {
          id: 'n_new',
          kind: 'output',
          x: 0,
          y: 0,
        });
        expect(result.ok).toBe(!hasOutput);
        if (!result.ok) expect(result.error.code).toBe('second-output-node');
      }),
    );
  });

  it('rejects an input node in the entry and accepts it elsewhere', () => {
    check(
      fc.property(projectArb, n, (project, k) => {
        const def = pickFrom(graphs(project), k);
        if (!def) return;
        const node: GraphNode = { id: 'n_in', kind: 'input', portName: 'zz', x: 0, y: 0 };
        const result = addNode(project, def.id, node);
        const isEntry = def.id === project.entryDefId;
        expect(result.ok).toBe(!isEntry);
        if (!result.ok) expect(result.error.code).toBe('entry-input-node');
      }),
    );
  });

  it('rejects an id that is in use and a definition that is not a graph', () => {
    const project = seedProject();
    const dup = addNode(project, 'def_main', {
      id: 'n_map',
      kind: 'literal',
      x: 0,
      y: 0,
    });
    expect(dup.ok ? null : dup.error.code).toBe('uniqueIds');
    const lost = addNode(project, 'nope', { id: 'n_z', kind: 'literal', x: 0, y: 0 });
    expect(lost.ok ? null : lost.error.code).toBe('unknown-definition');
    const withCode = addDefinition(project, {
      id: 'def_c',
      kind: 'code',
      name: 'c',
      origin: 'user',
      code: 'export function c() {}',
    });
    if (!withCode.ok) throw new Error('setup failed');
    const onCode = addNode(withCode.value, 'def_c', {
      id: 'n_z',
      kind: 'literal',
      x: 0,
      y: 0,
    });
    expect(onCode.ok ? null : onCode.error.code).toBe('not-a-graph-definition');
  });
});

describe('edgesWellFormed: removeNodes and removeEdges', () => {
  it('removes a node together with each edge that touches it', () => {
    check(
      fc.property(projectArb, n, n, (project, a, k) => {
        const def = pickFrom(graphs(project), k);
        const node = def && pickFrom(def.body.nodes, a);
        if (!def || !node) return;
        const result = removeNodes(project, def.id, [node.id]);
        if (!result.ok) throw new Error('an existing node must be removable');
        const next = (result.value.definitions[def.id] as GraphDefinition).body;
        expect(next.nodes.map((x) => x.id)).toEqual(
          def.body.nodes.filter((x) => x.id !== node.id).map((x) => x.id),
        );
        expect(next.edges).toEqual(
          def.body.edges.filter((e) => e.from.node !== node.id && e.to.node !== node.id),
        );
      }),
    );
  });

  it('rejects an id that does not exist', () => {
    const project = seedProject();
    const a = removeNodes(project, 'def_main', ['n_missing']);
    expect(a.ok ? null : a.error.code).toBe('unknown-node');
    const b = removeEdges(project, 'def_main', ['e_1', 'e_missing']);
    expect(b.ok ? null : b.error.code).toBe('unknown-edge');
  });
});

describe('uniqueNames and entryIsMain: definitions', () => {
  it('rejects a new definition that has a used name or a used id', () => {
    const project = seedProject();
    const base = { origin: 'user' as const, kind: 'code' as const, code: '' };
    const sameName = addDefinition(project, { ...base, id: 'def_new', name: 'main' });
    expect(sameName.ok ? null : sameName.error.code).toBe('duplicate-name');
    const sameId = addDefinition(project, { ...base, id: 'def_double', name: 'fresh' });
    expect(sameId.ok ? null : sameId.error.code).toBe('duplicate-definition-id');
  });

  it('rejects a new graph definition that breaks a graph rule', () => {
    const two: GraphNode[] = [
      { id: 'o1', kind: 'output', x: 0, y: 0 },
      { id: 'o2', kind: 'output', x: 0, y: 0 },
    ];
    const bad = addDefinition(seedProject(), {
      id: 'def_bad',
      kind: 'graph',
      name: 'bad',
      origin: 'user',
      body: { nodes: two, edges: [] },
    });
    expect(bad.ok ? null : bad.error.code).toBe('atMostOneOutput');
  });

  it('gives a rename a free name and keeps the name of a rename to itself', () => {
    check(
      fc.property(projectArb, n, n, (project, a, b) => {
        const defs = Object.values(project.definitions).filter(
          (d) => d.id !== project.entryDefId,
        );
        const def = pickFrom(defs, a);
        if (!def) return;
        const index = indexFor(project);
        const name = NAMES[b % NAMES.length];
        const result = renameDefinition(project, index, def.id, name);
        if (!result.ok) throw new Error('a rename must succeed');
        const others = index
          .all()
          .filter((d) => d.id !== def.id)
          .map((d) => d.name);
        const got = result.value.definitions[def.id].name;
        expect(others).not.toContain(got);
        // A name that nobody else uses stays as it is (after the cleanup of bad characters).
        if (!others.includes(name.replace(/[^A-Za-z0-9_$]/g, '_'))) {
          expect(got).toBe(name.replace(/[^A-Za-z0-9_$]/g, '_'));
        }
        const again = renameDefinition(result.value, indexFor(result.value), def.id, got);
        expect(again.ok && again.value.definitions[def.id].name).toBe(got);
      }),
    );
  });

  it('protects the entry', () => {
    const project = seedProject();
    const index = indexFor(project);
    const renamed = renameDefinition(project, index, 'def_main', 'other');
    expect(renamed.ok ? null : renamed.error.code).toBe('entry-protected');
    const deleted = deleteDefinition(project, 'def_main');
    expect(deleted.ok ? null : deleted.error.code).toBe('entry-protected');
  });

  it('rejects the delete of a definition that another definition uses', () => {
    const project = seedProject();
    const used = deleteDefinition(project, 'def_double');
    expect(used.ok ? null : used.error.code).toBe('definition-in-use');
    const fib = fibonacciProject();
    // A definition that calls itself can be deleted when nobody else uses it.
    const free = deleteDefinition(
      {
        ...fib,
        definitions: { ...fib.definitions, def_main: seedProject().definitions.def_main },
      },
      'def_fib',
    );
    expect(free.ok).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// The loader runs the same rules
// ---------------------------------------------------------------------------

describe('deserializeProject', () => {
  const load = (project: Project) => deserializeProject(serializeProject(project));

  it('accepts the start projects', () => {
    for (const p of starts) expect(load(p).ok).toBe(true);
  });

  it('accepts a project after any accepted command sequence', () => {
    check(
      fc.property(projectArb, (project) => {
        const result = load(project);
        expect(result.ok && result.value).toEqual(project);
      }),
      100,
    );
  });

  const mutate = (change: (p: Project) => void): Project => {
    const copy = structuredClone(seedProject());
    change(copy);
    return copy;
  };
  const main = (p: Project) => p.definitions['def_main'] as GraphDefinition;

  const cases: [string, Project, string][] = [
    [
      'two output nodes',
      mutate((p) => main(p).body.nodes.push({ id: 'o2', kind: 'output', x: 0, y: 0 })),
      'atMostOneOutput',
    ],
    [
      'an input node in the entry',
      mutate((p) =>
        main(p).body.nodes.push({ id: 'i1', kind: 'input', portName: 'q', x: 0, y: 0 }),
      ),
      'entryIsMain',
    ],
    [
      'a node cycle',
      mutate((p) => {
        // Feed the sum back into the map: map -> sum -> map.
        const first = main(p).body.edges.find((e) => e.id === 'e_1')!;
        first.from.node = 'n_sum';
      }),
      'acyclic',
    ],
    [
      'two edges on one port',
      mutate((p) =>
        main(p).body.edges.push({
          id: 'e_d',
          from: { node: 'n_nums', port: 'out' },
          to: { node: 'n_map', port: 'items' },
        }),
      ),
      'oneEdgePerInputPort',
    ],
    [
      'an edge to a node that does not exist',
      mutate((p) =>
        main(p).body.edges.push({
          id: 'e_m',
          from: { node: 'n_none', port: 'out' },
          to: { node: 'n_map', port: 'fn' },
        }),
      ),
      'edgesWellFormed',
    ],
    [
      'an edge that starts at an output node',
      mutate((p) =>
        main(p).body.edges.push({
          id: 'e_o',
          from: { node: 'n_out', port: 'out' },
          to: { node: 'n_map', port: 'fn' },
        }),
      ),
      'edgesWellFormed',
    ],
    [
      'an edge to a port that does not exist',
      mutate((p) =>
        main(p).body.edges.push({
          id: 'e_p',
          from: { node: 'n_nums', port: 'out' },
          to: { node: 'n_out', port: 'zz' },
        }),
      ),
      'edgesWellFormed',
    ],
    [
      'a used node id',
      mutate((p) =>
        main(p).body.nodes.push({ id: 'n_map', kind: 'literal', x: 0, y: 0 }),
      ),
      'uniqueIds',
    ],
    [
      'an entry with another name',
      mutate((p) => (main(p).name = 'start')),
      'entryIsMain',
    ],
    [
      'two definitions with one name',
      mutate((p) => (p.definitions['def_double'].name = 'main')),
      'uniqueNames',
    ],
    [
      'a key that is not the id',
      mutate((p) => (p.definitions['def_x'] = p.definitions['def_double'])),
      'definitionKeysMatchIds',
    ],
  ];

  it.each(cases)('rejects %s', (_name, project, code) => {
    const result = load(project);
    expect(result.ok ? null : result.error.code).toBe(code);
  });

  it('rejects text that is not a project', () => {
    for (const text of [
      '',
      'not json',
      '{}',
      '{"entryDefId":"a","definitions":{"a":{}}}',
      'null',
    ]) {
      const result = deserializeProject(text);
      expect(result.ok ? null : result.error.code).toBe('invalid-project');
    }
  });
});
