/**
 * Ready-made projects the toolbar can load — the starter demo plus anything
 * that shows off a language feature the starter doesn't reach.
 *
 * Each entry builds a fresh `Project` on demand (never a shared object: the
 * store mutates what it is given).
 */

import type { GraphDefinition, GraphEdge, GraphNode, Project } from './types';
import { edge } from './builders';
import { seedProject } from './seed';

export interface ProjectExample {
  id: string;
  name: string;
  description: string;
  build(): Project;
}

function fibMain(): GraphDefinition {
  const nodes: GraphNode[] = [
    {
      id: 'n_seed',
      kind: 'literal',
      literalType: 'number',
      literalValue: 10,
      x: 80,
      y: 240,
    },
    { id: 'n_fib', kind: 'call', defId: 'def_fib', x: 340, y: 240 },
    { id: 'n_log', kind: 'call', defId: 'lib.log', x: 620, y: 240 },
    { id: 'n_out', kind: 'output', x: 900, y: 240 },
  ];
  return {
    id: 'def_main',
    kind: 'graph',
    name: 'main',
    origin: 'user',
    category: 'Project',
    description: 'Entry point',
    body: {
      nodes,
      edges: [
        edge('e_m1', ['n_seed', 'out'], ['n_fib', 'n']),
        edge('e_m2', ['n_fib', 'out'], ['n_log', 'value']),
        edge('e_m3', ['n_log', 'out'], ['n_out', 'in']),
      ],
    },
  };
}

function fibNodes(): GraphNode[] {
  return [
    {
      id: 'n_n',
      kind: 'input',
      portName: 'n',
      declaredType: 'number',
      x: 60,
      y: 260,
    },
    {
      id: 'n_two',
      kind: 'literal',
      literalType: 'number',
      literalValue: 2,
      x: 60,
      y: 400,
    },
    {
      id: 'n_one',
      kind: 'literal',
      literalType: 'number',
      literalValue: 1,
      x: 60,
      y: 540,
    },
    { id: 'n_base', kind: 'call', defId: 'lib.lessThan', x: 340, y: 120 },
    { id: 'n_sub1', kind: 'call', defId: 'lib.subtract', x: 340, y: 400 },
    { id: 'n_sub2', kind: 'call', defId: 'lib.subtract', x: 340, y: 560 },
    { id: 'n_rec1', kind: 'call', defId: 'def_fib', x: 620, y: 400 },
    { id: 'n_rec2', kind: 'call', defId: 'def_fib', x: 620, y: 560 },
    { id: 'n_add', kind: 'call', defId: 'lib.add', x: 880, y: 480 },
    { id: 'n_sel', kind: 'call', defId: 'lib.select', x: 1140, y: 260 },
    { id: 'n_out', kind: 'output', x: 1420, y: 260 },
  ];
}

function fibEdges(): GraphEdge[] {
  return [
    // base case: n < 2
    edge('e_f1', ['n_n', 'out'], ['n_base', 'a']),
    edge('e_f2', ['n_two', 'out'], ['n_base', 'b']),
    // recursive case: fib(n - 1) + fib(n - 2)
    edge('e_f3', ['n_n', 'out'], ['n_sub1', 'a']),
    edge('e_f4', ['n_one', 'out'], ['n_sub1', 'b']),
    edge('e_f5', ['n_n', 'out'], ['n_sub2', 'a']),
    edge('e_f6', ['n_two', 'out'], ['n_sub2', 'b']),
    edge('e_f7', ['n_sub1', 'out'], ['n_rec1', 'n']),
    edge('e_f8', ['n_sub2', 'out'], ['n_rec2', 'n']),
    edge('e_f9', ['n_rec1', 'out'], ['n_add', 'a']),
    edge('e_f10', ['n_rec2', 'out'], ['n_add', 'b']),
    // pick a branch
    edge('e_f11', ['n_base', 'out'], ['n_sel', 'condition']),
    edge('e_f12', ['n_n', 'out'], ['n_sel', 'then']),
    edge('e_f13', ['n_add', 'out'], ['n_sel', 'otherwise']),
    edge('e_f14', ['n_sel', 'out'], ['n_out', 'in']),
  ];
}

function fibDefinition(): GraphDefinition {
  return {
    id: 'def_fib',
    kind: 'graph',
    name: 'fib',
    origin: 'user',
    category: 'Project',
    description: 'n < 2 ? n : fib(n − 1) + fib(n − 2)',
    returnType: 'number',
    body: { nodes: fibNodes(), edges: fibEdges() },
  };
}

/**
 * Recursive Fibonacci — the canonical demonstration that a definition may
 * call itself.
 *
 *   main:  10 ─▶ fib ─▶ log ─▶ output
 *   fib(n: number): number
 *          n < 2  ?  n  :  fib(n − 1) + fib(n − 2)
 *
 * The conditional is `select`, whose `then`/`otherwise` ports are lazy, so
 * codegen emits the recursive branch inside a thunk and only the taken side
 * ever runs — without that, the base case could never stop the recursion.
 *
 * `returnType: 'number'` documents the signature and keeps the definition
 * typeable under edits. tsc happens to infer this exact body — `add`'s
 * declared `number` return breaks the circularity — but it gives up the
 * moment a recursive call's value is what the definition returns (TS7023),
 * which is the shape most recursive graphs take.
 */
export function fibonacciProject(): Project {
  return {
    name: 'Fibonacci',
    entryDefId: 'def_main',
    definitions: { def_main: fibMain(), def_fib: fibDefinition() },
  };
}

export const projectExamples: ProjectExample[] = [
  {
    id: 'starter',
    name: 'Starter',
    description:
      'Literals, a nested definition, map over a function reference, and an effect',
    build: seedProject,
  },
  {
    id: 'fibonacci',
    name: 'Fibonacci',
    description: 'Recursion: fib calls itself down both branches of a lazy conditional',
    build: fibonacciProject,
  },
];
