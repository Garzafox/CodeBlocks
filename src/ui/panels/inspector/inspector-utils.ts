/**
 * Helpers for the Inspector sub-components. UI only.
 */

import { store } from '../../../core/project.svelte';
import type {
  DefinitionId,
  GraphBody,
  GraphNode,
  LiteralType,
  NodeId,
} from '../../../core/types';

export const LITERAL_TYPES: LiteralType[] = ['number', 'string', 'boolean', 'json'];

const LITERAL_CONVERTERS: Record<LiteralType, (v: unknown) => unknown> = {
  number: (v) => {
    const next = typeof v === 'number' ? v : Number(v);
    return Number.isFinite(next) ? next : 0;
  },
  string: (v) => (typeof v === 'string' ? v : (JSON.stringify(v) ?? '')),
  boolean: (v) => Boolean(v),
  json: (v) => (v === undefined ? null : v),
};

/** The value a literal holds after its type changes to `type`. */
export function convertLiteralValue(value: unknown, type: LiteralType): unknown {
  return LITERAL_CONVERTERS[type](value);
}

/** Change the type of a literal node and convert its value. */
export function switchLiteralType(n: GraphNode, t: LiteralType): void {
  if (n.literalType === t) return;
  store.updateLiteral(n.id, t, convertLiteralValue(n.literalValue, t));
}

/** Definition-level problems: codegen's own (structural, and phrased with
 * the fix) ahead of the raw compiler diagnostics they explain. */
export function defErrorsFor(id: DefinitionId): string[] {
  const structural = store.codegenProblems
    .filter((p) => p.defId === id && p.nodeId === undefined)
    .map((p) => p.message);
  return [...structural, ...(store.typecheck?.defErrors[id] ?? [])];
}

export function portTypeText(node: GraphNode, portId: string): string {
  return store.typecheck?.portTypes[`${store.currentDefId}:${node.id}:${portId}`] ?? '';
}

const NODE_LABELS: Record<GraphNode['kind'], (n: GraphNode) => string> = {
  call: (n) => callLabel(n),
  fnref: (n) => callLabel(n),
  literal: (n) => `literal (${n.literalType ?? '?'})`,
  input: (n) => `input ${n.portName ?? ''}`.trim(),
  output: () => 'output',
};

function callLabel(n: GraphNode): string {
  return (n.defId && store.index.get(n.defId)?.name) || n.kind;
}

/** A short human label for a node, for wire descriptions. */
export function nodeLabel(body: GraphBody | null, id: NodeId): string {
  const n = body?.nodes.find((x) => x.id === id);
  return n ? NODE_LABELS[n.kind](n) : id;
}
