/**
 * Core data model for CodeBlocks — a visual dataflow programming tool.
 *
 * The graph is the program. A Project is a set of function Definitions;
 * each definition is either code-backed (a typed TS function) or
 * graph-backed (a subgraph of node instances). Every *body* is a pure DAG:
 * no loop-back edges between nodes, ever. Iteration is expressed with
 * higher-order library nodes (map/filter/reduce) that take function
 * references, or with recursion — a definition may call itself (directly or
 * through other definitions), which is a cycle in the *call* graph, not in
 * any body. See `GraphDefinition.returnType`.
 */

export type DefinitionId = string;
export type NodeId = string;
export type EdgeId = string;
/** Port ids are stable within a definition. For code definitions they are
 * the parameter names; the single output port of every node is `out`. */
export type PortId = string;

export const OUT_PORT: PortId = 'out';
/** The input port of an `output` node. */
export const IN_PORT: PortId = 'in';

// ---------------------------------------------------------------------------
// Graph bodies
// ---------------------------------------------------------------------------

export type NodeKind =
  /** Invokes a definition (library or user). Input ports mirror the callee's
   * parameters; one output port `out`. */
  | 'call'
  /** A constant. No inputs; one output port `out`. */
  | 'literal'
  /** A parameter of the enclosing graph definition. One output port `out`. */
  | 'input'
  /** The return value of the enclosing graph definition. One input port `in`.
   * At most one per graph body. */
  | 'output'
  /** A first-class reference to a definition (for map/filter/reduce etc).
   * No inputs; one output port `out` whose type is the function type. */
  | 'fnref';

export type LiteralType = 'number' | 'string' | 'boolean' | 'json';

export interface GraphNode {
  id: NodeId;
  kind: NodeKind;
  /** Canvas position. */
  x: number;
  y: number;
  /** kind 'call' | 'fnref': the referenced definition. */
  defId?: DefinitionId;
  /** kind 'literal': the constant's type + value. For 'json', `literalValue`
   * holds arbitrary JSON (arrays/objects). */
  literalType?: LiteralType;
  literalValue?: unknown;
  /** kind 'input': parameter name (a valid TS identifier, unique among the
   * body's input nodes). kind 'output': ignored (display only). */
  portName?: string;
  /** kind 'input': TS type annotation for the parameter, e.g. 'number',
   * 'string[]'. Defaults to 'unknown' when absent. */
  declaredType?: string;
}

export interface GraphEdge {
  id: EdgeId;
  /** Source output port (always `out` in v1). */
  from: { node: NodeId; port: PortId };
  /** Target input port. */
  to: { node: NodeId; port: PortId };
}

export interface GraphBody {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

// ---------------------------------------------------------------------------
// Definitions
// ---------------------------------------------------------------------------

export interface DefinitionBase {
  id: DefinitionId;
  /** Valid TS identifier; doubles as the generated function name and file
   * name (`definitions/<name>.ts`). Unique across the project + library. */
  name: string;
  description?: string;
  /** Palette grouping, e.g. 'Math', 'Logic', 'Arrays', 'Effects'. */
  category?: string;
  origin: 'library' | 'user';
}

export interface CodeDefinition extends DefinitionBase {
  kind: 'code';
  /** Full TS module source containing exactly one exported function whose
   * name equals `name`. Parameters become input ports; the return value is
   * the `out` port. */
  code: string;
  /** Marks the effect family (fetch/log/delay…). Display + ordering only;
   * codegen treats effects like any other call. */
  isEffect?: boolean;
  /** The exported function is `async` (calls are awaited; asyncness
   * propagates to calling graph definitions). */
  isAsync?: boolean;
  /** Ports declared as thunks `() => T` in the signature but connected as plain
   * `T`. Codegen wraps the incoming expression subtree in `() => (...)` so
   * only the taken branch of a conditional evaluates. */
  lazyPorts?: PortId[];
}

export interface GraphDefinition extends DefinitionBase {
  kind: 'graph';
  body: GraphBody;
  /** Explicit return type annotation, e.g. 'number', 'string[]'. Normally
   * omitted — tsc infers the return type from the body. **Recursive**
   * definitions may need it: TypeScript refuses to infer the return type of a
   * function referenced in its own return expression (TS7023), which happens
   * when the recursive call's value is what the definition returns. Codegen
   * wraps it in `Promise<…>` for async definitions. */
  returnType?: string;
}

export type Definition = CodeDefinition | GraphDefinition;

export interface Project {
  name: string;
  /** The entry definition — must be a GraphDefinition named `main` with no
   * input nodes. */
  entryDefId: DefinitionId;
  /** User definitions only. Library definitions live in `src/library` and
   * are looked up through DefinitionIndex. */
  definitions: Record<DefinitionId, Definition>;
}

/** Unified lookup over user + library definitions. */
export interface DefinitionIndex {
  get(id: DefinitionId): Definition | undefined;
  all(): Definition[];
}

// ---------------------------------------------------------------------------
// Ports (derived, not stored)
// ---------------------------------------------------------------------------

export interface PortSpec {
  id: PortId;
  label: string;
  direction: 'in' | 'out';
  /** True for lazy ports of code definitions (conditional branches). */
  lazy?: boolean;
}

export interface NodePorts {
  inputs: PortSpec[];
  outputs: PortSpec[];
}
