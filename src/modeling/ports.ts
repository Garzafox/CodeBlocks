/**
 * Port derivation. Ports are never stored — they derive from definitions:
 *  - code definition: exported function's parameters → input ports, return →
 *    single `out` port (parsed with the real TS compiler, cached by source).
 *  - graph definition: `input` nodes → parameters (ordered by y, then id),
 *    the `output` node → the `out` port.
 */

import {
  IN_PORT,
  OUT_PORT,
  type Definition,
  type DefinitionIndex,
  type GraphDefinition,
  type GraphNode,
  type NodePorts,
  type PortSpec,
} from './types';
import { parseCodeSignature } from './adapters/typescript-signature';

export { parseCodeSignature };

/** Ordered parameter list of a graph definition (input nodes by y, then id). */
export function graphInputNodes(def: GraphDefinition): GraphNode[] {
  return def.body.nodes
    .filter((n) => n.kind === 'input')
    .sort((a, b) => a.y - b.y || a.id.localeCompare(b.id));
}

export function graphOutputNode(def: GraphDefinition): GraphNode | undefined {
  return def.body.nodes.find((n) => n.kind === 'output');
}

/** Input/output port specs for a *definition* when used as a call node. */
export function definitionPorts(def: Definition): NodePorts {
  if (def.kind === 'code') {
    const sig = parseCodeSignature(def);
    return {
      inputs: sig.params.map((p) => ({
        id: p.name,
        label: p.name,
        direction: 'in' as const,
        lazy: p.lazy || undefined,
      })),
      outputs: [{ id: OUT_PORT, label: 'out', direction: 'out' as const }],
    };
  }
  return {
    inputs: graphInputNodes(def).map((n) => ({
      id: n.portName ?? n.id,
      label: n.portName ?? n.id,
      direction: 'in' as const,
    })),
    outputs: [{ id: OUT_PORT, label: 'out', direction: 'out' as const }],
  };
}

/** Port specs for a node instance inside a graph body. */
export function nodePorts(node: GraphNode, index: DefinitionIndex): NodePorts {
  switch (node.kind) {
    case 'call': {
      const def = node.defId ? index.get(node.defId) : undefined;
      if (!def) return { inputs: [], outputs: [] };
      return definitionPorts(def);
    }
    case 'literal':
    case 'fnref':
    case 'input':
      return {
        inputs: [],
        outputs: [{ id: OUT_PORT, label: 'out', direction: 'out' }],
      };
    case 'output':
      return {
        inputs: [{ id: IN_PORT, label: 'in', direction: 'in' }],
        outputs: [],
      };
  }
}

function callPortType(
  node: GraphNode,
  port: PortSpec,
  index: DefinitionIndex,
): string | undefined {
  const def = node.defId ? index.get(node.defId) : undefined;
  if (!def) return undefined;
  if (def.kind === 'code') {
    const sig = parseCodeSignature(def);
    if (port.direction === 'in') {
      return sig.params.find((p) => p.name === port.id)?.typeText;
    }
    return sig.returnTypeText;
  }
  if (port.direction !== 'in') return undefined;
  const input = graphInputNodes(def).find((n) => (n.portName ?? n.id) === port.id);
  return input?.declaredType;
}

/** Declared-type hint for a node's port (used for display before the type
 * service reports authoritative types). */
export function declaredPortType(
  node: GraphNode,
  port: PortSpec,
  index: DefinitionIndex,
): string | undefined {
  if (node.kind === 'call' && node.defId) return callPortType(node, port, index);
  if (port.direction !== 'out') return undefined;
  if (node.kind === 'input') return node.declaredType ?? 'unknown';
  if (node.kind === 'literal') {
    return node.literalType === 'json' ? undefined : node.literalType;
  }
  return undefined;
}
