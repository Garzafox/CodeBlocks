/**
 * Takes a snapshot of a code base at a git ref (ADR 0009).
 * `takeSnapshot` reads the ref through the ports. `buildSnapshot` is pure given the scanner.
 */

import {
  SCHEMA_VERSION,
  err,
  ok,
  parseAreaConfig,
  type AreaConfig,
  type Result,
  type Snapshot,
} from '../schema';
import type { Extractor } from './extractor';
import {
  AREA_CONFIG_PATH,
  TSCONFIG_PATH,
  isModulePath,
  selectPaths,
  type FileOptions,
} from './files';
import { buildModuleGraph, mergeOutput, sortedEdges, sortedNodes } from './graph';
import { readImportAliases, readWorkspaces } from './manifest';
import type { ModuleScanner, PortError, RepoReader } from './ports';
import { createResolver } from './resolver';

export interface AnalysisDeps<Program> {
  repo: RepoReader;
  scanner: ModuleScanner<Program>;
  extractors: readonly Extractor<Program>[];
}

export interface BuildInput<Program> {
  ref: string;
  commit: string;
  files: ReadonlyMap<string, string>;
  scanner: ModuleScanner<Program>;
  extractors: readonly Extractor<Program>[];
  options?: FileOptions;
}

export function buildSnapshot<Program>(
  input: BuildInput<Program>,
): Result<Snapshot, PortError> {
  const options = input.options ?? {};
  const sources = new Map(
    [...input.files].filter(([path]) => isModulePath(path, options)),
  );
  const scanned = input.scanner.scan({
    sources,
    tsconfig: input.files.get(TSCONFIG_PATH),
  });
  if (!scanned.ok) return scanned;
  const { program, modules, aliases } = scanned.value;
  const resolve = createResolver(new Set(sources.keys()), {
    aliases: [...aliases, ...readImportAliases(input.files)],
    workspaces: readWorkspaces(input.files),
  });
  const graph = buildModuleGraph(modules, resolve);
  for (const extractor of input.extractors) {
    mergeOutput(graph, extractor.extract({ program, sources }));
  }
  return ok({
    schemaVersion: SCHEMA_VERSION,
    kind: 'snapshot',
    ref: input.ref,
    commit: input.commit,
    nodes: sortedNodes(graph),
    edges: sortedEdges(graph),
  });
}

async function readTree(
  repo: RepoReader,
  commit: string,
  options: FileOptions,
): Promise<Result<Map<string, string>, PortError>> {
  const listed = await repo.listFiles(commit);
  if (!listed.ok) return listed;
  return repo.readFiles(commit, selectPaths(listed.value, options));
}

export async function takeSnapshot<Program>(
  deps: AnalysisDeps<Program>,
  ref: string,
  options: FileOptions = {},
): Promise<Result<Snapshot, PortError>> {
  const commit = await deps.repo.resolveCommit(ref);
  if (!commit.ok) return commit;
  const files = await readTree(deps.repo, commit.value, options);
  if (!files.ok) return files;
  return buildSnapshot({
    ref,
    commit: commit.value,
    files: files.value,
    scanner: deps.scanner,
    extractors: deps.extractors,
    options,
  });
}

/**
 * Reads the area config of a ref. No file at the ref means no config.
 * An invalid file is an error. Codemap does not fall back to the default areas (ADR 0009).
 */
export async function readAreaConfig(
  repo: RepoReader,
  ref: string,
): Promise<Result<AreaConfig | undefined, PortError>> {
  const commit = await repo.resolveCommit(ref);
  if (!commit.ok) return commit;
  const listed = await repo.listFiles(commit.value);
  if (!listed.ok) return listed;
  if (!listed.value.includes(AREA_CONFIG_PATH)) return ok(undefined);
  const files = await repo.readFiles(commit.value, [AREA_CONFIG_PATH]);
  if (!files.ok) return files;
  const parsed = parseAreaConfig(files.value.get(AREA_CONFIG_PATH) ?? '');
  if (!parsed.ok) {
    return err({ message: `${AREA_CONFIG_PATH} at ${ref}: ${parsed.error.message}` });
  }
  return ok(parsed.value);
}
