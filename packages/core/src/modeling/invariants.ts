/**
 * The aggregate rules, written as checks. See ADR 0004 and spec/model.qnt.
 *
 * Each check returns the list of broken rules. An empty list means the
 * aggregate is valid. The names of the rules are the names in the specification.
 * Commands do not call these checks. Each command checks its own preconditions.
 * Tests and the loader call these checks to prove the commands keep the rules.
 */

import { domainError, type DomainError, type InvariantName } from './errors';
import { err, ok, type Result } from './result';
import {
  IN_PORT,
  OUT_PORT,
  type GraphBody,
  type GraphDefinition,
  type GraphNode,
  type Project,
} from './types';

const broken = (name: InvariantName, message: string): DomainError =>
  domainError(name, message);

function duplicates<T>(items: T[]): T[] {
  const seen = new Set<T>();
  const dup = new Set<T>();
  for (const item of items) {
    if (seen.has(item)) dup.add(item);
    seen.add(item);
  }
  return [...dup];
}

/** Does the body have a node cycle? Kahn's algorithm, over the edges that join two nodes. */
export function hasCycle(body: GraphBody): boolean {
  const ids = new Set(body.nodes.map((n) => n.id));
  const indegree = new Map<string, number>([...ids].map((id) => [id, 0]));
  const edges = body.edges.filter((e) => ids.has(e.from.node) && ids.has(e.to.node));
  for (const e of edges) indegree.set(e.to.node, (indegree.get(e.to.node) ?? 0) + 1);
  const ready = [...ids].filter((id) => indegree.get(id) === 0);
  let visited = 0;
  while (ready.length) {
    const id = ready.pop()!;
    visited++;
    for (const e of edges) {
      if (e.from.node !== id) continue;
      const left = (indegree.get(e.to.node) ?? 0) - 1;
      indegree.set(e.to.node, left);
      if (left === 0) ready.push(e.to.node);
    }
  }
  return visited !== ids.size;
}

/** The input ports a node has, or null when they come from another definition.
 * The ports of a call node come from the callee. A change of the callee
 * can remove a port. The rules of one project do not look at the callee. */
function inputPortIds(node: GraphNode): string[] | null {
  if (node.kind === 'output') return [IN_PORT];
  return node.kind === 'call' ? null : [];
}

function edgeProblem(body: GraphBody, edge: GraphBody['edges'][number]): string | null {
  const src = body.nodes.find((n) => n.id === edge.from.node);
  const dst = body.nodes.find((n) => n.id === edge.to.node);
  if (!src || !dst) return `edge ${edge.id} joins a node that does not exist`;
  if (src.kind === 'output' || edge.from.port !== OUT_PORT) {
    return `edge ${edge.id} does not start at an output port`;
  }
  const ports = inputPortIds(dst);
  if (ports && !ports.includes(edge.to.port)) {
    return `edge ${edge.id} does not end at an input port`;
  }
  return null;
}

function checkEdges(body: GraphBody): DomainError[] {
  const out: DomainError[] = [];
  for (const e of body.edges) {
    const problem = edgeProblem(body, e);
    if (problem) out.push(broken('edgesWellFormed', problem));
  }
  const targets = body.edges.map((e) => `${e.to.node}:${e.to.port}`);
  for (const t of duplicates(targets)) {
    out.push(broken('oneEdgePerInputPort', `input port ${t} has more than one edge`));
  }
  return out;
}

function checkNodes(def: GraphDefinition): DomainError[] {
  const { nodes, edges } = def.body;
  const out: DomainError[] = [];
  const ids = [...nodes.map((n) => n.id), ...edges.map((e) => e.id)];
  for (const id of duplicates(ids))
    out.push(broken('uniqueIds', `id ${id} is used twice`));
  if (nodes.filter((n) => n.kind === 'output').length > 1) {
    out.push(broken('atMostOneOutput', `${def.name} has more than one output node`));
  }
  const names = nodes.filter((n) => n.kind === 'input').map((n) => n.portName);
  for (const name of duplicates(names.filter((n) => n !== undefined))) {
    out.push(broken('uniqueInputNames', `${def.name} has two inputs named ${name}`));
  }
  return out;
}

/** The broken rules of one graph definition. */
export function graphViolations(def: GraphDefinition): DomainError[] {
  const out = [...checkNodes(def), ...checkEdges(def.body)];
  if (hasCycle(def.body)) out.push(broken('acyclic', `${def.name} has a node cycle`));
  return out;
}

function entryViolations(project: Project): DomainError[] {
  const entry = project.definitions[project.entryDefId];
  if (!entry || entry.kind !== 'graph' || entry.name !== 'main') {
    return [broken('entryIsMain', 'the entry must be a graph definition named main')];
  }
  if (entry.body.nodes.some((n) => n.kind === 'input')) {
    return [broken('entryIsMain', 'the entry must have no input node')];
  }
  return [];
}

/** The broken rules of a project and of all its graph definitions. */
export function projectViolations(project: Project): DomainError[] {
  const defs = Object.entries(project.definitions);
  const out = entryViolations(project);
  for (const [key, def] of defs) {
    if (key !== def.id) {
      out.push(broken('definitionKeysMatchIds', `key ${key} holds definition ${def.id}`));
    }
  }
  for (const name of duplicates(defs.map(([, d]) => d.name))) {
    out.push(broken('uniqueNames', `the name ${name} is used twice`));
  }
  for (const [, def] of defs) {
    if (def.kind === 'graph') out.push(...graphViolations(def));
  }
  return out;
}

/** Ok with the project when it breaks no rule. Otherwise the first broken rule. */
export function validateProject(project: Project): Result<Project, DomainError> {
  const [first] = projectViolations(project);
  return first ? err(first) : ok(project);
}
