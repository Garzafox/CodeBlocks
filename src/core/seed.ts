/**
 * The seed project every fresh session opens with: a small demo showing the
 * core ideas — literals, library calls, a nested user definition (drill-in!),
 * a higher-order `map` over a function reference, and an effect (`log`).
 *
 *   [1,2,3,4,5] ─▶ map(·, double) ─▶ sum ─▶ log ─▶ output
 *
 * `double` is a user *graph* definition: x ─▶ multiply(x, 2) ─▶ out.
 */

import type { Project } from './types';

export function seedProject(): Project {
  return {
    name: 'Untitled project',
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
              id: 'n_nums',
              kind: 'literal',
              literalType: 'json',
              literalValue: [1, 2, 3, 4, 5],
              x: 60,
              y: 200,
            },
            { id: 'n_dblref', kind: 'fnref', defId: 'def_double', x: 60, y: 340 },
            { id: 'n_map', kind: 'call', defId: 'lib.map', x: 340, y: 240 },
            { id: 'n_sum', kind: 'call', defId: 'lib.sum', x: 620, y: 240 },
            { id: 'n_log', kind: 'call', defId: 'lib.log', x: 880, y: 240 },
            { id: 'n_out', kind: 'output', x: 1140, y: 240 },
          ],
          edges: [
            {
              id: 'e_1',
              from: { node: 'n_nums', port: 'out' },
              to: { node: 'n_map', port: 'items' },
            },
            {
              id: 'e_2',
              from: { node: 'n_dblref', port: 'out' },
              to: { node: 'n_map', port: 'fn' },
            },
            {
              id: 'e_3',
              from: { node: 'n_map', port: 'out' },
              to: { node: 'n_sum', port: 'items' },
            },
            {
              id: 'e_4',
              from: { node: 'n_sum', port: 'out' },
              to: { node: 'n_log', port: 'value' },
            },
            {
              id: 'e_5',
              from: { node: 'n_log', port: 'out' },
              to: { node: 'n_out', port: 'in' },
            },
          ],
        },
      },
      def_double: {
        id: 'def_double',
        kind: 'graph',
        name: 'double',
        origin: 'user',
        category: 'Project',
        description: 'x × 2',
        body: {
          nodes: [
            {
              id: 'n_x',
              kind: 'input',
              portName: 'x',
              declaredType: 'number',
              x: 60,
              y: 200,
            },
            {
              id: 'n_two',
              kind: 'literal',
              literalType: 'number',
              literalValue: 2,
              x: 60,
              y: 340,
            },
            { id: 'n_mul', kind: 'call', defId: 'lib.multiply', x: 340, y: 240 },
            { id: 'n_dout', kind: 'output', x: 620, y: 240 },
          ],
          edges: [
            {
              id: 'e_d1',
              from: { node: 'n_x', port: 'out' },
              to: { node: 'n_mul', port: 'a' },
            },
            {
              id: 'e_d2',
              from: { node: 'n_two', port: 'out' },
              to: { node: 'n_mul', port: 'b' },
            },
            {
              id: 'e_d3',
              from: { node: 'n_mul', port: 'out' },
              to: { node: 'n_dout', port: 'in' },
            },
          ],
        },
      },
    },
  };
}
