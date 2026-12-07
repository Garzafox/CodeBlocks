/**
 * Schema: the versioned JSON documents of Codemap and their validators (ADR 0009).
 * This context depends on no other context.
 */

export { err, ok, type Err, type Ok, type Result } from './result';
export { SCHEMA_VERSION } from './version';
export { parseDocument, parseWith, type ParseError } from './parse';
export { externalId, functionId, moduleId, routeId, tableId } from './ids';
export {
  EDGE_KINDS,
  IMPORT_VIA,
  parseSnapshot,
  snapshotSchema,
  type EdgeKind,
  type FunctionNode,
  type ModuleNode,
  type Snapshot,
  type SnapshotEdge,
  type SnapshotNode,
} from './snapshot';
export {
  areaConfigSchema,
  areaMapSchema,
  isAreaName,
  parseAreaConfig,
  parseAreaMap,
  type AreaConfig,
  type AreaMap,
} from './area';
export {
  diffSchema,
  parseDiff,
  type AreaChange,
  type AreaEdge,
  type AreaEdgeChange,
  type AreaMove,
  type Diff,
  type ExternalChange,
  type ModuleMove,
  type MoveGroup,
} from './diff';
