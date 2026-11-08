/**
 * Ready-made projects the toolbar can load — the starter demo plus anything
 * that shows off a language feature the starter doesn't reach.
 *
 * Each entry builds a fresh `Project` on demand (never a shared object: the
 * store mutates what it is given).
 */

import type { Project } from './types';
import { seedProject } from './seed';

export interface ProjectExample {
  id: string;
  name: string;
  description: string;
  build(): Project;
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
    definitions: {
      def_main: {
        id: 'def_main',
        kind: 'graph',
        name: 'main',
        origin: 'user',
        category: 'Project',
        description: 'Entry point',
        body: {
          nodes: [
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
          ],
          edges: [
            {
              id: 'e_m1',
              from: { node: 'n_seed', port: 'out' },
              to: { node: 'n_fib', port: 'n' },
            },
            {
              id: 'e_m2',
              from: { node: 'n_fib', port: 'out' },
              to: { node: 'n_log', port: 'value' },
            },
            {
              id: 'e_m3',
              from: { node: 'n_log', port: 'out' },
              to: { node: 'n_out', port: 'in' },
            },
          ],
        },
      },
      def_fib: {
        id: 'def_fib',
        kind: 'graph',
        name: 'fib',
        origin: 'user',
        category: 'Project',
        description: 'n < 2 ? n : fib(n − 1) + fib(n − 2)',
        returnType: 'number',
        body: {
          nodes: [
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
          ],
          edges: [
            // base case: n < 2
            {
              id: 'e_f1',
              from: { node: 'n_n', port: 'out' },
              to: { node: 'n_base', port: 'a' },
            },
            {
              id: 'e_f2',
              from: { node: 'n_two', port: 'out' },
              to: { node: 'n_base', port: 'b' },
            },
            // recursive case: fib(n - 1) + fib(n - 2)
            {
              id: 'e_f3',
              from: { node: 'n_n', port: 'out' },
              to: { node: 'n_sub1', port: 'a' },
            },
            {
              id: 'e_f4',
              from: { node: 'n_one', port: 'out' },
              to: { node: 'n_sub1', port: 'b' },
            },
            {
              id: 'e_f5',
              from: { node: 'n_n', port: 'out' },
              to: { node: 'n_sub2', port: 'a' },
            },
            {
              id: 'e_f6',
              from: { node: 'n_two', port: 'out' },
              to: { node: 'n_sub2', port: 'b' },
            },
            {
              id: 'e_f7',
              from: { node: 'n_sub1', port: 'out' },
              to: { node: 'n_rec1', port: 'n' },
            },
            {
              id: 'e_f8',
              from: { node: 'n_sub2', port: 'out' },
              to: { node: 'n_rec2', port: 'n' },
            },
            {
              id: 'e_f9',
              from: { node: 'n_rec1', port: 'out' },
              to: { node: 'n_add', port: 'a' },
            },
            {
              id: 'e_f10',
              from: { node: 'n_rec2', port: 'out' },
              to: { node: 'n_add', port: 'b' },
            },
            // pick a branch
            {
              id: 'e_f11',
              from: { node: 'n_base', port: 'out' },
              to: { node: 'n_sel', port: 'condition' },
            },
            {
              id: 'e_f12',
              from: { node: 'n_n', port: 'out' },
              to: { node: 'n_sel', port: 'then' },
            },
            {
              id: 'e_f13',
              from: { node: 'n_add', port: 'out' },
              to: { node: 'n_sel', port: 'otherwise' },
            },
            {
              id: 'e_f14',
              from: { node: 'n_sel', port: 'out' },
              to: { node: 'n_out', port: 'in' },
            },
          ],
        },
      },
    },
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
