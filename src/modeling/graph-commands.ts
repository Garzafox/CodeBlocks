/**
 * Commands on the graph definitions of a project. See ADR 0004.
 *
 * Each command is a pure function. It takes the project, which is the
 * aggregate root, and returns a result: the new project, or a domain error.
 * A command never changes its input. A rejected command gives no new project,
 * so the caller keeps the old one unchanged.
 * The caller gives the ids of new nodes and edges. This keeps the commands pure.
 */

import { fail, type DomainError } from './errors';
import { structuralConnectProblem } from './graph-ops';
import { uniqueInputName } from './naming';
import { err, ok, type Result } from './result';
import { sanitizeIdentifier } from './ids';
import type {
  DefinitionId,
  DefinitionIndex,
  EdgeId,
  GraphBody,
  GraphDefinition,
  GraphEdge,
  GraphNode,
  LiteralType,
  NodeId,
  Project,
} from './types';

type Edit = Result<Project, DomainError>;

function graphOf(
  project: Project,
  defId: DefinitionId,
): Result<GraphDefinition, DomainError> {
  const def = project.definitions[defId];
  if (!def) return fail('unknown-definition', `There is no definition ${defId}.`);
  if (def.kind !== 'graph') {
    return fail('not-a-graph-definition', `${def.name} is a code definition.`);
  }
  return ok(def);
}

function withBody(project: Project, def: GraphDefinition, body: GraphBody): Project {
  const next: GraphDefinition = { ...def, body };
  return { ...project, definitions: { ...project.definitions, [def.id]: next } };
}

/** Apply `change` to the body of a graph definition. */
function editBody(
  project: Project,
  defId: DefinitionId,
  change: (body: GraphBody, def: GraphDefinition) => Result<GraphBody, DomainError>,
): Edit {
  const found = graphOf(project, defId);
  if (!found.ok) return found;
  const changed = change(found.value.body, found.value);
  return changed.ok ? ok(withBody(project, found.value, changed.value)) : changed;
}

function nodeRule(
  project: Project,
  body: GraphBody,
  node: GraphNode,
  defId: DefinitionId,
): DomainError | null {
  if (body.nodes.some((n) => n.id === node.id)) {
    return fail('uniqueIds', `The id ${node.id} is already in use.`).error;
  }
  if (node.kind === 'output' && body.nodes.some((n) => n.kind === 'output')) {
    return fail('second-output-node', 'A body has at most one output node.').error;
  }
  if (node.kind === 'input' && defId === project.entryDefId) {
    return fail('entry-input-node', 'The entry definition has no input node.').error;
  }
  if (node.kind === 'input' && node.portName !== undefined) {
    const free = uniqueInputName(body, node.portName) === node.portName;
    if (!free)
      return fail('uniqueInputNames', `The input ${node.portName} exists.`).error;
  }
  return null;
}

/** Add a node. The id is new, a body has at most one output node,
 * the entry has no input node, and input names are unique. */
export function addNode(project: Project, defId: DefinitionId, node: GraphNode): Edit {
  return editBody(project, defId, (body) => {
    const problem = nodeRule(project, body, node, defId);
    if (problem) return err(problem);
    return ok({ ...body, nodes: [...body.nodes, node] });
  });
}

/** Add an edge. It replaces the edge on the same target port.
 * It is rejected when it would make a node cycle, or when a port does not exist. */
export function connect(
  project: Project,
  index: DefinitionIndex,
  defId: DefinitionId,
  edge: GraphEdge,
): Edit {
  return editBody(project, defId, (body) => {
    if (body.edges.some((e) => e.id === edge.id)) {
      return fail('uniqueIds', `The id ${edge.id} is already in use.`);
    }
    const problem = structuralConnectProblem(body, index, edge.from, edge.to);
    if (problem)
      return fail('invalid-edge', `The edge is not valid: ${problem}.`, problem);
    const kept = body.edges.filter(
      (e) => !(e.to.node === edge.to.node && e.to.port === edge.to.port),
    );
    return ok({ ...body, edges: [...kept, edge] });
  });
}

/** Remove nodes and all the edges that touch them. Each id must exist. */
export function removeNodes(project: Project, defId: DefinitionId, ids: NodeId[]): Edit {
  return editBody(project, defId, (body) => {
    const missing = ids.find((id) => !body.nodes.some((n) => n.id === id));
    if (missing !== undefined)
      return fail('unknown-node', `There is no node ${missing}.`);
    return ok({
      nodes: body.nodes.filter((n) => !ids.includes(n.id)),
      edges: body.edges.filter(
        (e) => !ids.includes(e.from.node) && !ids.includes(e.to.node),
      ),
    });
  });
}

/** Remove edges. Each id must exist. */
export function removeEdges(project: Project, defId: DefinitionId, ids: EdgeId[]): Edit {
  return editBody(project, defId, (body) => {
    const missing = ids.find((id) => !body.edges.some((e) => e.id === id));
    if (missing !== undefined)
      return fail('unknown-edge', `There is no edge ${missing}.`);
    return ok({ ...body, edges: body.edges.filter((e) => !ids.includes(e.id)) });
  });
}

interface NodeTarget {
  defId: DefinitionId;
  id: NodeId;
  /** When set, the node must have this kind. */
  kind?: GraphNode['kind'];
}

function editNode(
  project: Project,
  target: NodeTarget,
  change: (node: GraphNode, body: GraphBody) => GraphNode,
): Edit {
  const { defId, id, kind } = target;
  return editBody(project, defId, (body) => {
    const node = body.nodes.find((n) => n.id === id && (!kind || n.kind === kind));
    if (!node) return fail('unknown-node', `There is no ${kind ?? ''} node ${id}.`);
    const next = change(node, body);
    return ok({ ...body, nodes: body.nodes.map((n) => (n === node ? next : n)) });
  });
}

/** Move a node on the canvas. */
export function moveNode(
  project: Project,
  defId: DefinitionId,
  id: NodeId,
  to: { x: number; y: number },
): Edit {
  return editNode(project, { defId, id }, (node) => ({ ...node, x: to.x, y: to.y }));
}

/** Set the type and the value of a literal node. */
export function updateLiteral(
  project: Project,
  defId: DefinitionId,
  id: NodeId,
  literal: { type: LiteralType; value: unknown },
): Edit {
  return editNode(project, { defId, id, kind: 'literal' }, (node) => ({
    ...node,
    literalType: literal.type,
    literalValue: literal.value,
  }));
}

/** Set the name and the declared type of an input node.
 * When another input has the name, the node keeps its old name. */
export function updateInputNode(
  project: Project,
  defId: DefinitionId,
  id: NodeId,
  input: { name: string; declaredType: string },
): Edit {
  return editNode(project, { defId, id, kind: 'input' }, (node, body) => {
    const clean = sanitizeIdentifier(input.name);
    const clash = uniqueInputName(body, clean, id) !== clean;
    return {
      ...node,
      portName: clash ? node.portName : clean,
      declaredType: input.declaredType,
    };
  });
}

/** Set the return type of a graph definition. An empty string clears it. */
export function setReturnType(
  project: Project,
  defId: DefinitionId,
  returnType: string,
): Edit {
  const found = graphOf(project, defId);
  if (!found.ok) return found;
  const def = found.value;
  const clean = returnType.trim();
  if (clean === (def.returnType ?? '')) return ok(project);
  const next: GraphDefinition = { ...def };
  if (clean === '') delete next.returnType;
  else next.returnType = clean;
  return ok({ ...project, definitions: { ...project.definitions, [defId]: next } });
}
