import { compare } from '../analysis';
import type { AreaEdge, AreaEdgeChange, Snapshot, SnapshotNode } from '../schema';

/** The area of a node, the id of a table, or nothing for an external package. */
export type EndpointOf = (node: SnapshotNode) => string | undefined;

export interface SideView {
  snapshot: Snapshot;
  endpointOf: EndpointOf;
  skipFrom?: ReadonlySet<string>;
  /** Maps the id of a target to the id that it stands for. A shim stands for its target. */
  redirect?: ReadonlyMap<string, string>;
}

const MAX_REDIRECTS = 8;

function follow(id: string, redirect: ReadonlyMap<string, string> | undefined): string {
  let current = id;
  for (let i = 0; i < MAX_REDIRECTS; i++) {
    const next = redirect?.get(current);
    if (next === undefined) break;
    current = next;
  }
  return current;
}

const keyOf = (from: string, to: string, kind: string): string =>
  `${from}\u0000${to}\u0000${kind}`;

export function countAreaEdges(view: SideView): Map<string, number> {
  const nodes = new Map(view.snapshot.nodes.map((node) => [node.id, node]));
  const counts = new Map<string, number>();
  for (const edge of view.snapshot.edges) {
    if (view.skipFrom?.has(edge.from)) continue;
    const source = nodes.get(edge.from);
    const target = nodes.get(follow(edge.to, view.redirect));
    const from = source && view.endpointOf(source);
    const to = target && view.endpointOf(target);
    if (from === undefined || to === undefined || from === to) continue;
    const key = keyOf(from, to, edge.kind);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

function parseKey(key: string): Pick<AreaEdge, 'from' | 'to' | 'kind'> {
  const [from, to, kind] = key.split('\u0000');
  return { from, to, kind: kind as AreaEdge['kind'] };
}

export interface EdgeDiff {
  added: AreaEdge[];
  removed: AreaEdge[];
  changed: AreaEdgeChange[];
}

export function diffAreaEdges(
  base: ReadonlyMap<string, number>,
  head: ReadonlyMap<string, number>,
): EdgeDiff {
  const result: EdgeDiff = { added: [], removed: [], changed: [] };
  for (const [key, count] of head) {
    const before = base.get(key);
    if (before === undefined) result.added.push({ ...parseKey(key), count });
    else if (before !== count)
      result.changed.push({ ...parseKey(key), base: before, head: count });
  }
  for (const [key, count] of base) {
    if (!head.has(key)) result.removed.push({ ...parseKey(key), count });
  }
  const order = (
    a: Pick<AreaEdge, 'from' | 'to' | 'kind'>,
    b: Pick<AreaEdge, 'from' | 'to' | 'kind'>,
  ) => compare(keyOf(a.from, a.to, a.kind), keyOf(b.from, b.to, b.kind));
  result.added.sort(order);
  result.removed.sort(order);
  result.changed.sort(order);
  return result;
}

export function externalAreas(view: SideView): Map<string, Set<string>> {
  const nodes = new Map(view.snapshot.nodes.map((node) => [node.id, node]));
  const areas = new Map<string, Set<string>>();
  for (const edge of view.snapshot.edges) {
    const target = nodes.get(edge.to);
    const source = nodes.get(edge.from);
    if (target?.kind !== 'external' || !source || view.skipFrom?.has(edge.from)) continue;
    const area = view.endpointOf(source);
    if (area === undefined) continue;
    const set = areas.get(target.name) ?? new Set<string>();
    set.add(area);
    areas.set(target.name, set);
  }
  return areas;
}
