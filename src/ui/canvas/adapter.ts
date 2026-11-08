/**
 * Canvas adapter — pure mapping between the CodeBlocks graph model and
 * @xyflow/svelte node/edge arrays, plus small presentation helpers shared by
 * FlowCanvas / BlockNode / WireEdge. No Svelte imports; keep it testable.
 */

import type { Edge, Node } from '@xyflow/svelte';
import {
  IN_PORT,
  OUT_PORT,
  type DefinitionId,
  type DefinitionIndex,
  type GraphBody,
  type GraphNode,
  type LiteralType,
  type NodeId,
  type NodePorts,
  type PortId,
} from '../../core/types';
import { declaredPortType, nodePorts } from '../../core/ports';

// ---------------------------------------------------------------------------
// Flow node / edge shapes
// ---------------------------------------------------------------------------

export type BlockNodeData = {
  /** The enclosing definition (whose body this node lives in). */
  defId: DefinitionId;
  /** Structural snapshot of the graph node (positions come from xyflow). */
  node: GraphNode;
  ports: NodePorts;
  /** Declared-type fallback per port id (used until typecheck reports). */
  declaredTypes: Record<PortId, string | undefined>;
  /** For call/fnref: the referenced definition's display facts. */
  refName?: string;
  refCategory?: string;
  refIsEffect?: boolean;
  refMissing?: boolean;
  /** True when the referenced definition is a user graph def (drill-in). */
  drillable?: boolean;
  /** Category tint (CSS color string) — also used by the minimap. */
  tint: string;
};

export type WireEdgeData = {
  defId: DefinitionId;
  /** Declared-type fallback for the source `out` port. */
  declaredTypeText?: string;
};

export type BlockFlowNode = Node<BlockNodeData, 'block'>;
export type WireFlowEdge = Edge<WireEdgeData, 'wire'>;

export function nodeStateKey(defId: DefinitionId, nodeId: NodeId): string {
  return `${defId}:${nodeId}`;
}

export function portTypeKey(defId: DefinitionId, nodeId: NodeId, portId: PortId): string {
  return `${defId}:${nodeId}:${portId}`;
}

// ---------------------------------------------------------------------------
// Colors
// ---------------------------------------------------------------------------

/** Map a pretty-printed TS type text to one of the theme's type tokens. */
export function typeColorOf(typeText: string | undefined): string {
  const s = typeText?.trim() ?? '';
  if (s.length === 0) return 'var(--type-unknown)';
  const rule = TYPE_COLOR_RULES.find(([matches]) => matches(s));
  return rule ? rule[1] : 'var(--type-object)';
}

/** First match wins. Anything else is an object type. */
const TYPE_COLOR_RULES: [matches: (s: string) => boolean, color: string][] = [
  [(s) => s.includes('=>'), 'var(--type-function)'],
  [
    (s) => s.endsWith('[]') || s.startsWith('[') || /^(readonly\s+)?Array</.test(s),
    'var(--type-array)',
  ],
  [(s) => /^number\b/.test(s) || /^-?\d/.test(s), 'var(--type-number)'],
  [(s) => /^string\b/.test(s) || /^['"`]/.test(s), 'var(--type-string)'],
  [(s) => /^(boolean|true|false)\b/.test(s), 'var(--type-boolean)'],
  [(s) => /^(unknown|any|never|void|undefined|null)\b/.test(s), 'var(--type-unknown)'],
];

const CATEGORY_TOKENS: Record<string, string> = {
  math: 'var(--cat-math)',
  logic: 'var(--cat-logic)',
  strings: 'var(--cat-strings)',
  arrays: 'var(--cat-arrays)',
  objects: 'var(--cat-objects)',
  effects: 'var(--cat-effects)',
  project: 'var(--cat-project)',
};

export function categoryColorOf(category: string | undefined): string {
  if (!category) return 'var(--type-unknown)';
  return CATEGORY_TOKENS[category.toLowerCase()] ?? 'var(--cat-project)';
}

// ---------------------------------------------------------------------------
// Literal display
// ---------------------------------------------------------------------------

function truncate(s: string, max: number): string {
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

export function literalPreview(node: GraphNode): string {
  if (node.kind !== 'literal') return '';
  try {
    const s = JSON.stringify(node.literalValue);
    return truncate(s === undefined ? 'undefined' : s, 42);
  } catch {
    return truncate(String(node.literalValue), 42);
  }
}

export function literalDefault(type: LiteralType): unknown {
  switch (type) {
    case 'number':
      return 0;
    case 'string':
      return '';
    case 'boolean':
      return false;
    case 'json':
      return [];
  }
}

// ---------------------------------------------------------------------------
// Graph → flow arrays
// ---------------------------------------------------------------------------

function nodeTint(n: GraphNode, index: DefinitionIndex): string {
  if ((n.kind === 'call' || n.kind === 'fnref') && n.defId) {
    const ref = index.get(n.defId);
    if (ref) return categoryColorOf(ref.category);
  }
  if (n.kind === 'input' || n.kind === 'output') return 'var(--cat-project)';
  return 'var(--type-unknown)';
}

function isCallLike(n: GraphNode): boolean {
  return n.kind === 'call' || n.kind === 'fnref';
}

function buildNodeData(
  defId: DefinitionId,
  n: GraphNode,
  index: DefinitionIndex,
): BlockNodeData {
  const ports = nodePorts(n, index);
  const declaredTypes: Record<PortId, string | undefined> = {};
  for (const p of [...ports.inputs, ...ports.outputs]) {
    declaredTypes[p.id] = declaredPortType(n, p, index);
  }
  const ref = isCallLike(n) && n.defId ? index.get(n.defId) : undefined;
  return {
    defId,
    node: { ...n },
    ports,
    declaredTypes,
    refName: ref?.name,
    refCategory: ref?.category,
    refIsEffect: ref?.kind === 'code' && ref.isEffect === true,
    refMissing: isCallLike(n) && !ref,
    drillable: ref?.kind === 'graph',
    tint: nodeTint(n, index),
  };
}

/** Build the xyflow node array for a graph body. `prev` lets us preserve
 * transient interaction state (selection, in-flight drag positions) across
 * store-driven rebuilds. */
export function buildFlowNodes(
  defId: DefinitionId,
  body: GraphBody,
  index: DefinitionIndex,
  prev?: BlockFlowNode[],
): BlockFlowNode[] {
  const prevById = new Map((prev ?? []).map((n) => [n.id, n]));
  return body.nodes.map((n) => {
    const old = prevById.get(n.id);
    const flowNode: BlockFlowNode = {
      id: n.id,
      type: 'block',
      position: old?.dragging ? old.position : { x: n.x, y: n.y },
      data: buildNodeData(defId, n, index),
      selected: old?.selected ?? false,
    };
    if (old?.dragging) flowNode.dragging = true;
    return flowNode;
  });
}

/** Build the xyflow edge array for a graph body. */
export function buildFlowEdges(
  defId: DefinitionId,
  body: GraphBody,
  index: DefinitionIndex,
  prev?: WireFlowEdge[],
): WireFlowEdge[] {
  const prevById = new Map((prev ?? []).map((e) => [e.id, e]));
  const nodeById = new Map(body.nodes.map((n) => [n.id, n]));
  return body.edges.map((e) => {
    let declaredTypeText: string | undefined;
    const src = nodeById.get(e.from.node);
    if (src) {
      const outSpec = nodePorts(src, index).outputs.find((p) => p.id === e.from.port);
      if (outSpec) declaredTypeText = declaredPortType(src, outSpec, index);
    }
    return {
      id: e.id,
      type: 'wire' as const,
      source: e.from.node,
      sourceHandle: e.from.port,
      target: e.to.node,
      targetHandle: e.to.port,
      data: { defId, declaredTypeText },
      selected: prevById.get(e.id)?.selected ?? false,
    };
  });
}

/** Map an xyflow connection (or edge) back to graph port endpoints. */
export function connectionEndpoints(c: {
  source: string;
  target: string;
  sourceHandle?: string | null;
  targetHandle?: string | null;
}): { from: { node: NodeId; port: PortId }; to: { node: NodeId; port: PortId } } {
  return {
    from: { node: c.source, port: c.sourceHandle ?? OUT_PORT },
    to: { node: c.target, port: c.targetHandle ?? IN_PORT },
  };
}

// ---------------------------------------------------------------------------
// Palette drag & drop payload
// ---------------------------------------------------------------------------

export const PALETTE_MIME = 'application/codeblocks';

export interface PalettePayload {
  type: 'call' | 'fnref' | 'literal' | 'input' | 'output';
  defId?: DefinitionId;
  literalType?: LiteralType;
}

const PAYLOAD_TYPES = new Set(['call', 'fnref', 'literal', 'input', 'output']);

export function parsePalettePayload(dt: DataTransfer | null): PalettePayload | null {
  const raw = dt?.getData(PALETTE_MIME);
  if (!raw) return null;
  try {
    const p: unknown = JSON.parse(raw);
    if (
      p !== null &&
      typeof p === 'object' &&
      typeof (p as { type?: unknown }).type === 'string' &&
      PAYLOAD_TYPES.has((p as { type: string }).type)
    ) {
      return p as unknown as PalettePayload;
    }
  } catch {
    // fall through
  }
  return null;
}
