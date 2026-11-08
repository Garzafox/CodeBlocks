import { describe, expect, it } from 'vitest';
import {
  definitionCallees,
  isRecursive,
  structuralConnectProblem,
  topoSort,
} from './graph-ops';
import { fibonacciProject } from './examples';
import { seedProject } from './seed';
import { libraryDefinitions } from '../library';
import type { Definition, DefinitionIndex, GraphEdge, GraphNode, Project } from './types';

function indexFor(project: Project): DefinitionIndex {
  return {
    get: (id) => project.definitions[id] ?? libraryDefinitions.find((d) => d.id === id),
    all: () => [...Object.values(project.definitions), ...libraryDefinitions],
  };
}

/** A graph definition whose body is nothing but calls to `callees`. */
function caller(id: string, callees: string[]): Definition {
  return {
    id,
    kind: 'graph',
    name: id,
    origin: 'user',
    body: {
      nodes: callees.map((defId, i): GraphNode => ({
        id: `n_${i}`,
        kind: 'call',
        defId,
        x: 0,
        y: i,
      })),
      edges: [],
    },
  };
}

function projectOf(...defs: Definition[]): Project {
  const project: Project = {
    name: 'test',
    entryDefId: defs[0].id,
    definitions: {},
  };
  for (const d of defs) project.definitions[d.id] = d;
  return project;
}

describe('call-graph recursion', () => {
  it('sees no recursion in the starter project', () => {
    const index = indexFor(seedProject());
    expect(isRecursive(index, 'def_main')).toBe(false);
    expect(isRecursive(index, 'def_double')).toBe(false);
  });

  it('detects direct self-recursion but not its callers', () => {
    const index = indexFor(fibonacciProject());
    expect(isRecursive(index, 'def_fib')).toBe(true);
    // `main` calls a recursive function; that does not make main recursive.
    expect(isRecursive(index, 'def_main')).toBe(false);
  });

  it('detects mutual and indirect recursion', () => {
    const project = projectOf(
      caller('a', ['b']),
      caller('b', ['c']),
      caller('c', ['a']),
      caller('d', ['a']), // reaches the cycle without being in it
    );
    const index = indexFor(project);
    for (const id of ['a', 'b', 'c']) expect(isRecursive(index, id)).toBe(true);
    expect(isRecursive(index, 'd')).toBe(false);
  });

  it('ignores references to definitions that do not exist', () => {
    const project = projectOf(caller('a', ['ghost']));
    const index = indexFor(project);
    expect(definitionCallees(project.definitions['a'], index)).toEqual([]);
    expect(isRecursive(index, 'a')).toBe(false);
  });

  it('counts fnrefs, not just calls', () => {
    const project = projectOf({
      id: 'a',
      kind: 'graph',
      name: 'a',
      origin: 'user',
      body: {
        nodes: [{ id: 'n_0', kind: 'fnref', defId: 'a', x: 0, y: 0 }],
        edges: [],
      },
    });
    expect(isRecursive(indexFor(project), 'a')).toBe(true);
  });
});

describe('bodies stay acyclic', () => {
  it('still refuses an edge that would loop within one body', () => {
    // Recursion lives in the call graph; node edges must remain a DAG so
    // topoSort can order emission.
    const project = fibonacciProject();
    const body = (project.definitions['def_fib'] as { body: { nodes: GraphNode[] } })
      .body;
    const index = indexFor(project);
    const problem = structuralConnectProblem(
      body as never,
      index,
      { node: 'n_add', port: 'out' },
      { node: 'n_sub1', port: 'a' },
    );
    expect(problem).toBe('cycle');
  });

  it('orders a recursive body without complaint', () => {
    const project = fibonacciProject();
    const def = project.definitions['def_fib'];
    if (def.kind !== 'graph') throw new Error('expected a graph definition');
    const sorted = topoSort(def.body);
    if (!sorted.ok) throw new Error('expected an order');
    const order = sorted.value.map((n) => n.id);
    expect(order).toHaveLength(def.body.nodes.length);
    expect(order.indexOf('n_sub1')).toBeLessThan(order.indexOf('n_rec1'));
    expect(order.indexOf('n_add')).toBeLessThan(order.indexOf('n_sel'));
  });
});

describe('topoSort on a body with a node cycle', () => {
  it('returns an acyclic error and does not throw', () => {
    const node = (id: string): GraphNode => ({ id, kind: 'literal', x: 0, y: 0 });
    const edge = (id: string, from: string, to: string): GraphEdge => ({
      id,
      from: { node: from, port: 'out' },
      to: { node: to, port: 'in' },
    });
    const result = topoSort({
      nodes: [node('a'), node('b')],
      edges: [edge('e1', 'a', 'b'), edge('e2', 'b', 'a')],
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('acyclic');
  });
});
