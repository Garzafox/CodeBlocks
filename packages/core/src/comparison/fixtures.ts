import {
  SCHEMA_VERSION,
  externalId,
  moduleId,
  type Snapshot,
  type SnapshotEdge,
  type SnapshotNode,
} from '../schema';
import { compare, edgeKey } from '../analysis';

export interface ModuleSpec {
  imports?: string[];
  externals?: string[];
  reexports?: string[];
}

function addModule(
  nodes: Map<string, SnapshotNode>,
  edges: SnapshotEdge[],
  path: string,
  spec: ModuleSpec,
): void {
  const from = moduleId(path);
  nodes.set(from, {
    id: from,
    kind: 'module',
    path,
    loc: 10,
    exports: 1,
    reexports: (spec.reexports ?? []).map(moduleId),
  });
  for (const to of spec.imports ?? []) {
    edges.push({ from, to: moduleId(to), kind: 'import', via: 'static' });
  }
  for (const name of spec.externals ?? []) {
    nodes.set(externalId(name), { id: externalId(name), kind: 'external', name });
    edges.push({ from, to: externalId(name), kind: 'import', via: 'static' });
  }
}

export function snapshotOf(
  modules: Record<string, ModuleSpec>,
  extra: { nodes?: SnapshotNode[]; edges?: SnapshotEdge[] } = {},
): Snapshot {
  const nodes = new Map<string, SnapshotNode>();
  const edges: SnapshotEdge[] = [...(extra.edges ?? [])];
  for (const [path, spec] of Object.entries(modules)) addModule(nodes, edges, path, spec);
  for (const node of extra.nodes ?? []) nodes.set(node.id, node);
  return {
    schemaVersion: SCHEMA_VERSION,
    kind: 'snapshot',
    ref: 'r',
    commit: 'c',
    nodes: [...nodes.values()].sort((a, b) => compare(a.id, b.id)),
    edges: edges.sort((a, b) => compare(edgeKey(a), edgeKey(b))),
  };
}
