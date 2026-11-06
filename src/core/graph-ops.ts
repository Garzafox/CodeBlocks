/**
 * Pure graph queries and structural rules. No Svelte, no engine imports.
 * Mutating operations live on the project store; these helpers keep the DAG
 * invariants checkable from anywhere (store, codegen, tests).
 *
 * Two graphs, two rules: node edges inside a body must stay acyclic
 * (`wouldCreateCycle`, `topoSort`), while the *call* graph between
 * definitions may contain cycles — that's recursion (`isRecursive`).
 */

import type {
  Definition,
  DefinitionId,
  DefinitionIndex,
  GraphBody,
  GraphEdge,
  GraphNode,
  NodeId,
  PortId,
  Project,
} from './types';
import { nodePorts } from './ports';

export function nodeById(body: GraphBody, id: NodeId): GraphNode | undefined {
  return body.nodes.find((n) => n.id === id);
}

/** Incoming edge per input port (an input port accepts at most one wire). */
export function incomingEdge(
  body: GraphBody,
  node: NodeId,
  port: PortId,
): GraphEdge | undefined {
  return body.edges.find((e) => e.to.node === node && e.to.port === port);
}

export function outgoingEdges(body: GraphBody, node: NodeId): GraphEdge[] {
  return body.edges.filter((e) => e.from.node === node);
}

/** Would adding from→to create a cycle? (DFS from `to` looking for `from`.) */
export function wouldCreateCycle(
  body: GraphBody,
  from: NodeId,
  to: NodeId,
): boolean {
  if (from === to) return true;
  const adj = new Map<NodeId, NodeId[]>();
  for (const e of body.edges) {
    const list = adj.get(e.from.node) ?? [];
    list.push(e.to.node);
    adj.set(e.from.node, list);
  }
  const stack = [to];
  const seen = new Set<NodeId>();
  while (stack.length) {
    const cur = stack.pop()!;
    if (cur === from) return true;
    if (seen.has(cur)) continue;
    seen.add(cur);
    for (const next of adj.get(cur) ?? []) stack.push(next);
  }
  return false;
}

export type ConnectProblem =
  | 'missing-node'
  | 'missing-port'
  | 'cycle'
  | 'self'
  | 'not-an-output'
  | 'not-an-input';

/** Structural validation only — type validation is the type service's job.
 * Replacing an existing wire on the target port is allowed (the store swaps
 * it). Returns null when structurally OK. */
export function structuralConnectProblem(
  body: GraphBody,
  index: DefinitionIndex,
  from: { node: NodeId; port: PortId },
  to: { node: NodeId; port: PortId },
): ConnectProblem | null {
  const src = nodeById(body, from.node);
  const dst = nodeById(body, to.node);
  if (!src || !dst) return 'missing-node';
  if (src.id === dst.id) return 'self';
  const srcPorts = nodePorts(src, index);
  const dstPorts = nodePorts(dst, index);
  if (!srcPorts.outputs.some((p) => p.id === from.port)) return 'not-an-output';
  if (!dstPorts.inputs.some((p) => p.id === to.port)) return 'not-an-input';
  if (wouldCreateCycle(body, from.node, to.node)) return 'cycle';
  return null;
}

/** Topological order over the body's nodes (Kahn). Edges are the only
 * dependencies. Throws if a cycle exists (invariant violation — the store
 * never lets one in). Ties break by y then id for deterministic codegen. */
export function topoSort(body: GraphBody): GraphNode[] {
  const indegree = new Map<NodeId, number>();
  for (const n of body.nodes) indegree.set(n.id, 0);
  for (const e of body.edges) {
    if (!indegree.has(e.to.node) || !indegree.has(e.from.node)) continue;
    indegree.set(e.to.node, (indegree.get(e.to.node) ?? 0) + 1);
  }
  const byPosition = (a: GraphNode, b: GraphNode) =>
    a.y - b.y || a.x - b.x || a.id.localeCompare(b.id);
  const ready = body.nodes.filter((n) => indegree.get(n.id) === 0).sort(byPosition);
  const out: GraphNode[] = [];
  const nodeMap = new Map(body.nodes.map((n) => [n.id, n]));
  while (ready.length) {
    const n = ready.shift()!;
    out.push(n);
    for (const e of body.edges) {
      if (e.from.node !== n.id) continue;
      const d = (indegree.get(e.to.node) ?? 0) - 1;
      indegree.set(e.to.node, d);
      if (d === 0) {
        const target = nodeMap.get(e.to.node);
        if (target) {
          // Insert keeping deterministic order.
          const i = ready.findIndex((r) => byPosition(target, r) < 0);
          if (i === -1) ready.push(target);
          else ready.splice(i, 0, target);
        }
      }
    }
  }
  if (out.length !== body.nodes.length) {
    throw new Error('Graph contains a cycle — DAG invariant violated');
  }
  return out;
}

/** Definitions reachable from `entry` through call/fnref nodes (entry first,
 * dependency order not guaranteed). */
export function reachableDefinitions(
  project: Project,
  index: DefinitionIndex,
): Set<string> {
  const seen = new Set<string>();
  const stack = [project.entryDefId];
  while (stack.length) {
    const id = stack.pop()!;
    if (seen.has(id)) continue;
    const def = index.get(id);
    if (!def) continue;
    seen.add(id);
    if (def.kind === 'graph') {
      for (const n of def.body.nodes) {
        if ((n.kind === 'call' || n.kind === 'fnref') && n.defId) {
          stack.push(n.defId);
        }
      }
    }
  }
  return seen;
}

/** Definitions directly referenced by `def` through call/fnref nodes. */
export function definitionCallees(
  def: Definition,
  index: DefinitionIndex,
): DefinitionId[] {
  if (def.kind !== 'graph') return [];
  const out = new Set<DefinitionId>();
  for (const n of def.body.nodes) {
    if ((n.kind === 'call' || n.kind === 'fnref') && n.defId && index.get(n.defId)) {
      out.add(n.defId);
    }
  }
  return [...out];
}

/** Can `fromId` reach `targetId` by following calls/fnrefs? */
function callGraphReaches(
  index: DefinitionIndex,
  fromId: DefinitionId,
  targetId: DefinitionId,
): boolean {
  const seen = new Set<DefinitionId>();
  const stack = [fromId];
  while (stack.length) {
    const id = stack.pop()!;
    if (id === targetId) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    const def = index.get(id);
    if (def) stack.push(...definitionCallees(def, index));
  }
  return false;
}

/** Does this definition call itself, directly or through others? Recursion is
 * allowed; this reports it so the UI can offer the return type annotation
 * such definitions sometimes need (see `GraphDefinition.returnType`). */
export function isRecursive(index: DefinitionIndex, defId: DefinitionId): boolean {
  const def = index.get(defId);
  if (!def) return false;
  return definitionCallees(def, index).some(
    (id) => id === defId || callGraphReaches(index, id, defId),
  );
}
