/**
 * The diff document: the structural difference between a base and a head (ADR 0009).
 * One area map gives the areas of both sides: the area config at the head.
 */

import * as v from 'valibot';
import { EDGE_KINDS } from './snapshot';
import { parseDocument, type ParseError } from './parse';
import type { Result } from './result';
import { SCHEMA_VERSION } from './version';

const side = v.object({ ref: v.string(), commit: v.string() });
const count = v.pipe(v.number(), v.integer(), v.minValue(0));

const moveSchema = v.object({
  from: v.string(),
  to: v.string(),
  /** True when the old path is still in the head as a shim. */
  shim: v.boolean(),
});

const moveGroupSchema = v.object({
  /** The folder prefix of the old paths, for example `src/modeling/`. */
  from: v.string(),
  to: v.string(),
  count,
});

const areaMoveSchema = v.object({
  /** The path of the module in the head. */
  path: v.string(),
  from: v.string(),
  to: v.string(),
});

const areaChangeSchema = v.object({
  kind: v.picklist(['rename', 'merge']),
  from: v.string(),
  to: v.string(),
  modules: count,
});

const areaEdgeSchema = v.object({
  from: v.string(),
  to: v.string(),
  kind: v.picklist(EDGE_KINDS),
  count,
});

const areaEdgeChangeSchema = v.object({
  from: v.string(),
  to: v.string(),
  kind: v.picklist(EDGE_KINDS),
  base: count,
  head: count,
});

const externalChangeSchema = v.object({
  name: v.string(),
  /** The areas that stopped importing the package. */
  left: v.array(v.string()),
  /** The areas that started to import the package. */
  entered: v.array(v.string()),
});

export const diffSchema = v.object({
  schemaVersion: v.literal(SCHEMA_VERSION),
  kind: v.literal('diff'),
  base: side,
  head: side,
  modules: v.object({
    added: v.array(v.string()),
    removed: v.array(v.string()),
    moved: v.array(moveSchema),
  }),
  moveGroups: v.array(moveGroupSchema),
  areaMoves: v.array(areaMoveSchema),
  areaChanges: v.array(areaChangeSchema),
  areaEdges: v.object({
    added: v.array(areaEdgeSchema),
    removed: v.array(areaEdgeSchema),
    changed: v.array(areaEdgeChangeSchema),
  }),
  externals: v.array(externalChangeSchema),
  functions: v.object({
    added: v.array(v.string()),
    removed: v.array(v.string()),
    moved: v.array(v.object({ from: v.string(), to: v.string() })),
  }),
});

export type Diff = v.InferOutput<typeof diffSchema>;
export type ModuleMove = v.InferOutput<typeof moveSchema>;
export type MoveGroup = v.InferOutput<typeof moveGroupSchema>;
export type AreaMove = v.InferOutput<typeof areaMoveSchema>;
export type AreaChange = v.InferOutput<typeof areaChangeSchema>;
export type AreaEdge = v.InferOutput<typeof areaEdgeSchema>;
export type AreaEdgeChange = v.InferOutput<typeof areaEdgeChangeSchema>;
export type ExternalChange = v.InferOutput<typeof externalChangeSchema>;

export function parseDiff(text: string): Result<Diff, ParseError> {
  return parseDocument(diffSchema, text);
}
