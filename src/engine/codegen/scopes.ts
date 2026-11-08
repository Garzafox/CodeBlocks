/**
 * Scope planning. A scope is 'root' or a lazy argument of a call node
 * (`${nodeId}|${portId}`). A node lands in the deepest scope that holds all
 * of its consumers. Only the taken branch of a lazy argument then evaluates.
 */

import type { GraphEdge, GraphNode, NodeId, PortId } from '../../core/types';

export type ScopeKey = string;
export const ROOT: ScopeKey = 'root';

class ScopeTree {
  private parent = new Map<ScopeKey, ScopeKey>();

  setParent(scope: ScopeKey, parent: ScopeKey): void {
    this.parent.set(scope, parent);
  }

  private parentOf(scope: ScopeKey): ScopeKey {
    return this.parent.get(scope) ?? ROOT;
  }

  private depth(scope: ScopeKey): number {
    let d = 0;
    while (scope !== ROOT) {
      scope = this.parentOf(scope);
      d++;
    }
    return d;
  }

  /** Lowest common ancestor of two scopes. */
  lca(a: ScopeKey, b: ScopeKey): ScopeKey {
    let da = this.depth(a);
    let db = this.depth(b);
    while (da > db) {
      a = this.parentOf(a);
      da--;
    }
    while (db > da) {
      b = this.parentOf(b);
      db--;
    }
    while (a !== b) {
      a = this.parentOf(a);
      b = this.parentOf(b);
    }
    return a;
  }
}

export interface ScopePlanInput {
  /** Nodes that get a statement, in topological order. */
  emittable: GraphNode[];
  nodeMap: Map<NodeId, GraphNode>;
  consumers: Map<NodeId, GraphEdge[]>;
  lazyPortsOf: (n: GraphNode) => Set<PortId>;
  isAsyncCall: (n: GraphNode) => boolean;
}

/** The scope that one consumer edge asks for, or null for a missing target. */
function scopeForEdge(
  e: GraphEdge,
  input: ScopePlanInput,
  scopeOf: Map<NodeId, ScopeKey>,
  tree: ScopeTree,
): ScopeKey | null {
  const target = input.nodeMap.get(e.to.node);
  if (!target) return null;
  if (target.kind === 'output') return ROOT;
  const targetScope = scopeOf.get(target.id) ?? ROOT;
  if (!input.lazyPortsOf(target).has(e.to.port)) return targetScope;
  const lazyScope = `${target.id}|${e.to.port}`;
  tree.setParent(lazyScope, targetScope);
  return lazyScope;
}

function scopeForNode(
  n: GraphNode,
  input: ScopePlanInput,
  scopeOf: Map<NodeId, ScopeKey>,
  tree: ScopeTree,
): ScopeKey {
  let scope: ScopeKey | null = null;
  for (const e of input.consumers.get(n.id) ?? []) {
    const s = scopeForEdge(e, input, scopeOf, tree);
    if (s === null) continue;
    scope = scope === null ? s : tree.lca(scope, s);
  }
  // `await` can't live inside a sync thunk — hoist async calls to root.
  if (input.isAsyncCall(n)) return ROOT;
  return scope ?? ROOT;
}

/** Assign every emittable node to a scope; return the nodes per scope. */
export function planScopes(input: ScopePlanInput): Map<ScopeKey, GraphNode[]> {
  const scopeOf = new Map<NodeId, ScopeKey>();
  const tree = new ScopeTree();

  // Consumers first = reverse topo order.
  for (const n of [...input.emittable].reverse()) {
    scopeOf.set(n.id, scopeForNode(n, input, scopeOf, tree));
  }
  // Make sure every lazy scope is registered even when empty.
  for (const n of input.emittable) {
    if (n.kind !== 'call') continue;
    const parent = scopeOf.get(n.id) ?? ROOT;
    for (const p of input.lazyPortsOf(n)) tree.setParent(`${n.id}|${p}`, parent);
  }

  const byScope = new Map<ScopeKey, GraphNode[]>();
  for (const n of input.emittable) {
    const s = scopeOf.get(n.id) ?? ROOT;
    const list = byScope.get(s) ?? [];
    list.push(n);
    byScope.set(s, list);
  }
  return byScope;
}
