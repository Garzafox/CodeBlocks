/**
 * Per-definition emission. `emitGraphFunction` writes one graph definition as
 * a TypeScript function declaration.
 *
 * Every node gets its own `const` statement. Recursion return-type inference
 * and the measured worker stack depth depend on this shape. Do not merge
 * statements.
 */

import {
  type CodegenProblem,
  type SpanMap,
  type DefinitionId,
  type DefinitionIndex,
  type GraphDefinition,
  type GraphEdge,
  type GraphNode,
  type NodeId,
  type PortId,
  graphInputNodes,
  graphOutputNode,
  parseCodeSignature,
  topoSort,
} from '../../modeling';
import { Emitter } from './emitter';
import { planScopes, ROOT, type ScopeKey } from './scopes';

export interface EmitOptions {
  def: GraphDefinition;
  index: DefinitionIndex;
  asyncDefs: Set<DefinitionId>;
  /** Instrumented (bundle) vs clean (display). */
  instrument: boolean;
  /** Emit `export` (display files only). */
  exported: boolean;
  /** Record spans into this map (display only). */
  spans?: SpanMap;
  path?: string;
  problems: CodegenProblem[];
}

interface CalleeInfo {
  name: string;
  params: { name: string; lazy: boolean; optional: boolean }[];
  isAsync: boolean;
  missing: boolean;
}

type SpanRecord = Record<string, { path: string; start: number; length: number }>;

function calleeInfo(
  node: GraphNode,
  index: DefinitionIndex,
  asyncDefs: Set<DefinitionId>,
): CalleeInfo {
  const def = node.defId ? index.get(node.defId) : undefined;
  if (!def) return { name: 'undefined', params: [], isAsync: false, missing: true };
  if (def.kind === 'code') {
    const sig = parseCodeSignature(def);
    return {
      name: def.name,
      params: sig.params.map((p) => ({
        name: p.name,
        lazy: p.lazy,
        optional: p.optional,
      })),
      isAsync: def.isAsync === true,
      missing: false,
    };
  }
  return {
    name: def.name,
    params: graphInputNodes(def).map((n) => ({
      name: n.portName ?? n.id,
      lazy: false,
      optional: false,
    })),
    isAsync: asyncDefs.has(def.id),
    missing: false,
  };
}

/** The `): T` annotation for a graph definition, or undefined to let tsc
 * infer. Async definitions return a promise, so the declared type — which the
 * user writes as the *value* type — is wrapped unless they wrapped it. */
function returnAnnotation(def: GraphDefinition, isAsync: boolean): string | undefined {
  const declared = def.returnType?.trim();
  if (!declared) return undefined;
  if (!isAsync) return declared;
  return /^Promise\s*</.test(declared) ? declared : `Promise<${declared}>`;
}

function literalExpr(node: GraphNode): string {
  try {
    const s = JSON.stringify(node.literalValue);
    return s === undefined ? 'undefined' : s;
  } catch {
    return 'undefined';
  }
}

class FunctionEmitter {
  private readonly def: GraphDefinition;
  private readonly defId: DefinitionId;
  private readonly isAsync: boolean;
  private readonly nodeMap: Map<NodeId, GraphNode>;
  /** Incoming edge per `${node}:${port}`. */
  private readonly incoming = new Map<string, GraphEdge>();
  private readonly consumers = new Map<NodeId, GraphEdge[]>();
  private readonly infoCache = new Map<NodeId, CalleeInfo>();
  private readonly byScope: Map<ScopeKey, GraphNode[]>;

  constructor(
    private readonly opts: EmitOptions,
    private readonly out: Emitter,
  ) {
    this.def = opts.def;
    this.defId = opts.def.id;
    this.isAsync = opts.asyncDefs.has(this.defId);
    this.nodeMap = new Map(opts.def.body.nodes.map((n) => [n.id, n]));
    this.indexEdges();
    this.byScope = this.planScopes();
  }

  private indexEdges(): void {
    for (const e of this.def.body.edges) {
      if (!this.nodeMap.has(e.from.node) || !this.nodeMap.has(e.to.node)) continue;
      this.incoming.set(`${e.to.node}:${e.to.port}`, e);
      const list = this.consumers.get(e.from.node) ?? [];
      list.push(e);
      this.consumers.set(e.from.node, list);
    }
  }

  private planScopes(): Map<ScopeKey, GraphNode[]> {
    const sorted = topoSort(this.def.body);
    if (!sorted.ok) {
      // A valid project has no cycle. Report the problem and emit no node.
      this.opts.problems.push({ defId: this.defId, message: sorted.error.message });
    }
    const emittable = (sorted.ok ? sorted.value : []).filter(
      (n) => n.kind === 'call' || n.kind === 'literal' || n.kind === 'fnref',
    );
    return planScopes({
      emittable,
      nodeMap: this.nodeMap,
      consumers: this.consumers,
      lazyPortsOf: (n) => this.lazyPortsOf(n),
      isAsyncCall: (n) => n.kind === 'call' && this.infoOf(n).isAsync,
    });
  }

  private infoOf(n: GraphNode): CalleeInfo {
    let info = this.infoCache.get(n.id);
    if (!info) {
      info = calleeInfo(n, this.opts.index, this.opts.asyncDefs);
      this.infoCache.set(n.id, info);
    }
    return info;
  }

  private lazyPortsOf(n: GraphNode): Set<PortId> {
    if (n.kind !== 'call') return new Set();
    return new Set(
      this.infoOf(n)
        .params.filter((p) => p.lazy)
        .map((p) => p.name),
    );
  }

  private refExpr(nodeId: NodeId): string {
    const n = this.nodeMap.get(nodeId);
    if (n?.kind === 'input') return n.portName ?? n.id;
    return `v_${nodeId}`;
  }

  private problem(nodeId: NodeId, message: string): void {
    this.opts.problems.push({ defId: this.defId, nodeId, message });
  }

  private recordSpan(
    map: SpanRecord | undefined,
    key: string,
    start: number,
    length: number,
  ): void {
    const { spans, path } = this.opts;
    if (map && spans && path) map[key] = { path, start, length };
  }

  private recordPosition(
    kind: 'outPortPositions' | 'callPositions',
    nodeId: NodeId,
    pos: number,
  ): void {
    const { spans, path } = this.opts;
    if (spans && path) spans[kind][`${this.defId}:${nodeId}`] = { path, pos };
  }

  private recordNodeSpan(
    nodeId: NodeId,
    indentLength: number,
    stmtStart: number,
    stmtLine: number,
  ): void {
    const { spans, path } = this.opts;
    if (!spans || !path) return;
    spans.nodeSpans[`${this.defId}:${nodeId}`] = {
      path,
      start: stmtStart + indentLength,
      length: this.out.pos - stmtStart - indentLength - 1, // trim trailing \n
      line: stmtLine,
    };
  }

  /** Emit one node's `const` statement (recursing into lazy thunk args). */
  private emitStatement(n: GraphNode, indent: string): void {
    const { out, defId } = this;
    const { instrument } = this.opts;
    const stmtStart = out.pos;
    const stmtLine = out.line;

    if (instrument && n.kind === 'call') {
      out.push(`${indent}__t.s(${JSON.stringify(defId)}, ${JSON.stringify(n.id)});\n`);
    }
    out.push(`${indent}const `);
    const identStart = out.pos;
    out.push(`v_${n.id}`);
    this.recordPosition('outPortPositions', n.id, identStart);
    out.push(' = ');
    if (instrument) {
      out.push(`__t.n(${JSON.stringify(defId)}, ${JSON.stringify(n.id)}, `);
    }
    this.emitNodeExpr(n, indent);
    if (instrument) out.push(')');
    out.push(';\n');

    this.recordNodeSpan(n.id, indent.length, stmtStart, stmtLine);
  }

  /** The right-hand side for a node. */
  private emitNodeExpr(n: GraphNode, indent: string): void {
    switch (n.kind) {
      case 'literal':
        this.out.push(literalExpr(n));
        return;
      case 'fnref':
        this.emitFnref(n);
        return;
      case 'call':
        this.emitCall(n, indent);
        return;
      default:
        this.out.push('undefined');
    }
  }

  private emitFnref(n: GraphNode): void {
    const info = this.infoOf(n);
    if (info.missing) this.problem(n.id, 'Unknown function reference');
    this.out.push(info.missing ? 'undefined' : info.name);
  }

  private emitCall(n: GraphNode, indent: string): void {
    const { out } = this;
    const info = this.infoOf(n);
    if (info.missing) {
      this.problem(n.id, 'Unknown definition');
      out.push('undefined');
      return;
    }
    if (info.isAsync) out.push('await ');
    const calleeStart = out.pos;
    out.push(info.name);
    this.recordPosition('callPositions', n.id, calleeStart);
    out.push('(');
    info.params.forEach((param, i) => {
      if (i > 0) out.push(', ');
      this.emitArg(n, param, indent);
    });
    out.push(')');
  }

  private emitArg(
    n: GraphNode,
    param: CalleeInfo['params'][number],
    indent: string,
  ): void {
    const { out } = this;
    const edge = this.incoming.get(`${n.id}:${param.name}`);
    const argStart = out.pos;
    if (param.lazy) {
      this.emitLazyArg(n, param.name, edge, indent);
    } else if (edge) {
      out.push(this.refExpr(edge.from.node));
    } else {
      out.push('undefined');
      if (!param.optional) this.problem(n.id, `Input “${param.name}” is not connected`);
    }
    if (edge) {
      this.recordSpan(this.opts.spans?.edgeSpans, edge.id, argStart, out.pos - argStart);
    }
  }

  /** A lazy argument: `() => expr` or `() => { …scope statements…; return expr; }`. */
  private emitLazyArg(
    call: GraphNode,
    port: PortId,
    edge: GraphEdge | undefined,
    indent: string,
  ): void {
    const { out } = this;
    if (!edge) {
      out.push('undefined');
      this.problem(call.id, `Input “${port}” is not connected`);
      return;
    }
    const scoped = this.byScope.get(`${call.id}|${port}`) ?? [];
    if (scoped.length === 0) {
      out.push(`() => ${this.refExpr(edge.from.node)}`);
      return;
    }
    const inner = indent + '  ';
    out.push('() => {\n');
    for (const s of scoped) this.emitStatement(s, inner);
    out.push(`${inner}return ${this.refExpr(edge.from.node)};\n${indent}}`);
  }

  private emitSignature(): void {
    const { out, defId } = this;
    if (this.opts.exported) out.push('export ');
    if (this.isAsync) out.push('async ');
    out.push(`function ${this.def.name}(`);
    graphInputNodes(this.def).forEach((n, i) => {
      if (i > 0) out.push(', ');
      const nameStart = out.pos;
      out.push(n.portName ?? n.id);
      this.recordPosition('outPortPositions', n.id, nameStart);
      out.push(`: ${n.declaredType ?? 'unknown'}`);
    });
    out.push(')');
    const annotation = returnAnnotation(this.def, this.isAsync);
    if (annotation) out.push(`: ${annotation}`);
    out.push(' {\n');
    if (this.opts.instrument) {
      out.push(`  __t.enterDef(${JSON.stringify(defId)});\n  try {\n`);
    }
  }

  private emitReturn(output: GraphNode, bodyIndent: string): void {
    const { out, defId } = this;
    const { instrument } = this.opts;
    const retEdge = this.incoming.get(`${output.id}:in`);
    if (!retEdge) this.problem(output.id, 'Output is not connected');
    const stmtStart = out.pos;
    const stmtLine = out.line;
    out.push(`${bodyIndent}return `);
    if (instrument) {
      out.push(
        `__t.n(${JSON.stringify(defId)}, ${JSON.stringify(output.id)}, ` +
          `__t.ret(${JSON.stringify(defId)}, `,
      );
    }
    const argStart = out.pos;
    out.push(retEdge ? this.refExpr(retEdge.from.node) : 'undefined');
    if (retEdge) {
      this.recordSpan(
        this.opts.spans?.edgeSpans,
        retEdge.id,
        argStart,
        out.pos - argStart,
      );
    }
    if (instrument) out.push('))');
    out.push(';\n');
    this.recordNodeSpan(output.id, bodyIndent.length, stmtStart, stmtLine);
  }

  emit(): void {
    const { out } = this;
    const { instrument } = this.opts;
    this.emitSignature();

    const bodyIndent = instrument ? '    ' : '  ';
    for (const n of this.byScope.get(ROOT) ?? []) this.emitStatement(n, bodyIndent);

    const output = graphOutputNode(this.def);
    if (output) this.emitReturn(output, bodyIndent);

    if (instrument) out.push('  } finally {\n    __t.exitDef();\n  }\n');
    out.push('}\n');
  }
}

export function emitGraphFunction(opts: EmitOptions, out: Emitter): void {
  new FunctionEmitter(opts, out).emit();
}
