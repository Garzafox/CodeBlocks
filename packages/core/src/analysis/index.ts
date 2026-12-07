/**
 * Analysis: takes a snapshot of a code base at a git ref, and makes the area map (ADR 0009).
 * Other code imports this context only through this file.
 */

export {
  takeSnapshot,
  buildSnapshot,
  readAreaConfig,
  type AnalysisDeps,
  type BuildInput,
} from './snapshot';
export type {
  RepoReader,
  GitChanges,
  PathChange,
  ModuleScanner,
  PortError,
  ScanInput,
  ScanResult,
  ModuleFacts,
  RawImport,
  PathAlias,
  ImportVia,
} from './ports';
export type { Extractor, ExtractInput, ExtractOutput } from './extractor';
export {
  buildAreaMap,
  createAreaOf,
  defaultArea,
  areaGroup,
  DEFAULT_AREA_DEPTH,
  ROOT_AREA,
  type AreaOf,
} from './areas';
export { AREA_CONFIG_PATH, isModulePath, selectPaths, type FileOptions } from './files';
export { compare } from './sort';
export { edgeKey } from './graph';
