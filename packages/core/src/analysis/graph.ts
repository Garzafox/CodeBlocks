import { externalId, moduleId, type SnapshotEdge, type SnapshotNode } from '../schema';
import type { ModuleFacts } from './ports';
import type { Resolution } from './resolver';
import { compare } from './sort';

export type Resolve = (from: string, specifier: string) => Resolution;

export interface Graph {
  nodes: Map<string, SnapshotNode>;
  edges: Map<string, SnapshotEdge>;
}

export const edgeKey = (edge: SnapshotEdge): string =>
  [edge.from, edge.to, edge.kind, edge.via ?? ''].join('\u0000');

export function addEdge(graph: Graph, edge: SnapshotEdge): void {
  graph.edges.set(edgeKey(edge), edge);
}

function addImports(graph: Graph, facts: ModuleFacts, resolve: Resolve): void {
  const from = moduleId(facts.path);
  for (const { specifier, via } of facts.imports) {
    const target = resolve(facts.path, specifier);
    if (target.kind === 'module' && target.path !== facts.path) {
      addEdge(graph, { from, to: moduleId(target.path), kind: 'import', via });
    } else if (target.kind === 'external') {
      const to = externalId(target.name);
      graph.nodes.set(to, { id: to, kind: 'external', name: target.name });
      addEdge(graph, { from, to, kind: 'import', via });
    }
  }
}

function reexportsOf(facts: ModuleFacts, resolve: Resolve): string[] {
  const targets = facts.reexports.map((specifier) => resolve(facts.path, specifier));
  const ids = targets.flatMap((target) =>
    target.kind === 'module' ? [moduleId(target.path)] : [],
  );
  return [...new Set(ids)].sort(compare);
}

export function buildModuleGraph(
  modules: readonly ModuleFacts[],
  resolve: Resolve,
): Graph {
  const graph: Graph = { nodes: new Map(), edges: new Map() };
  for (const facts of modules) {
    const id = moduleId(facts.path);
    graph.nodes.set(id, {
      id,
      kind: 'module',
      path: facts.path,
      loc: facts.loc,
      exports: facts.exports,
      reexports: reexportsOf(facts, resolve),
    });
    addImports(graph, facts, resolve);
  }
  return graph;
}

/** A node id that exists stays as it is. */
export function mergeOutput(
  graph: Graph,
  output: { nodes: readonly SnapshotNode[]; edges: readonly SnapshotEdge[] },
): void {
  for (const node of output.nodes)
    if (!graph.nodes.has(node.id)) graph.nodes.set(node.id, node);
  for (const edge of output.edges) addEdge(graph, edge);
}

const compareEdges = (a: SnapshotEdge, b: SnapshotEdge): number =>
  compare(edgeKey(a), edgeKey(b));

export function sortedNodes(graph: Graph): SnapshotNode[] {
  return [...graph.nodes.values()].sort((a, b) => compare(a.id, b.id));
}

export function sortedEdges(graph: Graph): SnapshotEdge[] {
  return [...graph.edges.values()].sort(compareEdges);
}
