/**
 * The snapshot document: the nodes and the edges of one code base at one git ref.
 * A snapshot holds no areas (ADR 0009, section 6).
 */

import * as v from 'valibot';
import { parseDocument, type ParseError } from './parse';
import type { Result } from './result';
import { SCHEMA_VERSION } from './version';

const moduleNodeSchema = v.object({
  id: v.string(),
  kind: v.literal('module'),
  path: v.string(),
  /** Lines of code that are not blank. */
  loc: v.pipe(v.number(), v.integer(), v.minValue(0)),
  exports: v.pipe(v.number(), v.integer(), v.minValue(0)),
  /**
   * The ids of the modules that this module re-exports.
   * The list is not empty only when the module has no other statement than imports and re-exports.
   */
  reexports: v.array(v.string()),
});

const externalNodeSchema = v.object({
  id: v.string(),
  kind: v.literal('external'),
  name: v.string(),
});

const functionNodeSchema = v.object({
  id: v.string(),
  kind: v.literal('function'),
  /** The path of the module that declares the function. */
  module: v.string(),
  name: v.string(),
  functionKind: v.picklist(['query', 'mutation', 'action', 'http']),
  visibility: v.picklist(['public', 'internal']),
});

const tableNodeSchema = v.object({
  id: v.string(),
  kind: v.literal('table'),
  name: v.string(),
});

const routeNodeSchema = v.object({
  id: v.string(),
  kind: v.literal('route'),
  /** The URL path, for example `/posts/$id`. */
  path: v.string(),
  /** The path of the module that declares the route. */
  module: v.string(),
});

export const nodeSchema = v.variant('kind', [
  moduleNodeSchema,
  externalNodeSchema,
  functionNodeSchema,
  tableNodeSchema,
  routeNodeSchema,
]);

export const EDGE_KINDS = ['import', 'call', 'read', 'write'] as const;
export const IMPORT_VIA = ['static', 'dynamic', 'url'] as const;

export const edgeSchema = v.object({
  from: v.string(),
  to: v.string(),
  kind: v.picklist(EDGE_KINDS),
  /** How an import edge is written. Only import edges have it. */
  via: v.optional(v.picklist(IMPORT_VIA)),
});

export const snapshotSchema = v.object({
  schemaVersion: v.literal(SCHEMA_VERSION),
  kind: v.literal('snapshot'),
  /** The ref as the user gave it, for example `main`. */
  ref: v.string(),
  commit: v.string(),
  /** Sorted by id. */
  nodes: v.array(nodeSchema),
  /** Sorted by from, to, kind and via. */
  edges: v.array(edgeSchema),
});

export type SnapshotNode = v.InferOutput<typeof nodeSchema>;
export type SnapshotEdge = v.InferOutput<typeof edgeSchema>;
export type Snapshot = v.InferOutput<typeof snapshotSchema>;
export type ModuleNode = Extract<SnapshotNode, { kind: 'module' }>;
export type FunctionNode = Extract<SnapshotNode, { kind: 'function' }>;
export type EdgeKind = SnapshotEdge['kind'];

export function parseSnapshot(text: string): Result<Snapshot, ParseError> {
  return parseDocument(snapshotSchema, text);
}
