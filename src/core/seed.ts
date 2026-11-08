/**
 * The seed project every fresh session opens with: a small demo showing the
 * core ideas — literals, library calls, a nested user definition (drill-in!),
 * a higher-order `map` over a function reference, and an effect (`log`).
 *
 *   [1,2,3,4,5] ─▶ map(·, double) ─▶ sum ─▶ log ─▶ output
 *
 * `double` is a user *graph* definition: x ─▶ multiply(x, 2) ─▶ out.
 */

import type { GraphEdge, GraphNode, GraphDefinition, Project } from './types';

/** A wire from `from` (an `out` style port) to `to`. */
const edge = (
  id: string,
  from: [node: string, port: string],
  to: [node: string, port: string],
): GraphEdge => ({
  id,
  from: { node: from[0], port: from[1] },
  to: { node: to[0], port: to[1] },
});

function mainDefinition(): GraphDefinition {
  const nodes: GraphNode[] = [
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
        edge('e_1', ['n_nums', 'out'], ['n_map', 'items']),
        edge('e_2', ['n_dblref', 'out'], ['n_map', 'fn']),
        edge('e_3', ['n_map', 'out'], ['n_sum', 'items']),
        edge('e_4', ['n_sum', 'out'], ['n_log', 'value']),
        edge('e_5', ['n_log', 'out'], ['n_out', 'in']),
      ],
    },
  };
}

function doubleDefinition(): GraphDefinition {
  const nodes: GraphNode[] = [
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
  ];
  return {
    id: 'def_double',
    kind: 'graph',
    name: 'double',
    origin: 'user',
    category: 'Project',
    description: 'x × 2',
    body: {
      nodes,
      edges: [
        edge('e_d1', ['n_x', 'out'], ['n_mul', 'a']),
        edge('e_d2', ['n_two', 'out'], ['n_mul', 'b']),
        edge('e_d3', ['n_mul', 'out'], ['n_dout', 'in']),
      ],
    },
  };
}

export function seedProject(): Project {
  return {
    name: 'Untitled project',
    entryDefId: 'def_main',
    definitions: {
      def_main: mainDefinition(),
      def_double: doubleDefinition(),
    },
  };
}
