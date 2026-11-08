/**
 * Port derivation. Ports are never stored — they derive from definitions:
 *  - code definition: exported function's parameters → input ports, return →
 *    single `out` port (parsed with the real TS compiler, cached by source).
 *  - graph definition: `input` nodes → parameters (ordered by y, then id),
 *    the `output` node → the `out` port.
 */

import ts from 'typescript';
import {
  IN_PORT,
  OUT_PORT,
  type CodeDefinition,
  type Definition,
  type DefinitionIndex,
  type GraphDefinition,
  type GraphNode,
  type NodePorts,
  type PortSpec,
} from './types';

export interface CodeSignature {
  params: { name: string; typeText: string; lazy: boolean; optional: boolean }[];
  returnTypeText: string;
  found: boolean;
}

const signatureCache = new Map<string, CodeSignature>();

function findSignatureFunction(
  source: ts.SourceFile,
  name: string,
): ts.FunctionDeclaration | undefined {
  const declarations = source.statements.filter(ts.isFunctionDeclaration);
  // Prefer the function with the definition's name. Otherwise use the first
  // named function declaration.
  return (
    declarations.find((stmt) => stmt.name?.text === name) ??
    declarations.find((stmt) => stmt.name)
  );
}

function parseParameter(
  p: ts.ParameterDeclaration,
  source: ts.SourceFile,
  lazySet: Set<string>,
): CodeSignature['params'][number] {
  const name = ts.isIdentifier(p.name) ? p.name.text : p.name.getText(source);
  const lazy = lazySet.has(name);
  let typeText = p.type ? p.type.getText(source) : 'unknown';
  if (lazy) {
    // Declared as `() => T`; the connected/displayed type is T.
    const m = /^\(\s*\)\s*=>\s*(.+)$/.exec(typeText);
    if (m) typeText = m[1];
  }
  const optional = p.questionToken !== undefined || p.initializer !== undefined;
  return { name, typeText, lazy, optional };
}

/** Parse a code definition's exported function signature (syntax only — the
 * authoritative types come from the typecheck service; this provides port
 * lists and declared-type hints). */
export function parseCodeSignature(def: CodeDefinition): CodeSignature {
  const cacheKey = `${def.code} ${(def.lazyPorts ?? []).join(',')}`;
  const cached = signatureCache.get(cacheKey);
  if (cached) return cached;

  const source = ts.createSourceFile(
    `${def.name}.ts`,
    def.code,
    ts.ScriptTarget.ES2022,
    /* setParentNodes */ false,
    ts.ScriptKind.TS,
  );
  const fn = findSignatureFunction(source, def.name);
  const lazySet = new Set(def.lazyPorts ?? []);
  const sig: CodeSignature = fn
    ? {
        found: true,
        params: fn.parameters.map((p) => parseParameter(p, source, lazySet)),
        returnTypeText: fn.type ? fn.type.getText(source) : 'unknown',
      }
    : { found: false, params: [], returnTypeText: 'unknown' };

  signatureCache.set(cacheKey, sig);
  return sig;
}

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
