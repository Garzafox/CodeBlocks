import {
  buildAreaMap,
  readAreaConfig,
  takeSnapshot,
  type AnalysisDeps,
  type PortError,
} from '@codeblocks/core/analysis';
import { diffSnapshots } from '@codeblocks/core/comparison';
import type { AreaMap, Diff, Result, Snapshot } from '@codeblocks/core/schema';
import { err, ok } from '@codeblocks/core/schema';

export interface SnapshotReport {
  snapshot: Snapshot;
  areaMap: AreaMap;
}

export interface Options {
  includeTests: boolean;
}

export async function snapshotCommand<Program>(
  deps: AnalysisDeps<Program>,
  ref: string,
  options: Options,
): Promise<Result<SnapshotReport, PortError>> {
  const [snapshot, config] = await Promise.all([
    takeSnapshot(deps, ref, options),
    readAreaConfig(deps.repo, ref),
  ]);
  if (!snapshot.ok) return snapshot;
  if (!config.ok) return config;
  const paths = snapshot.value.nodes.flatMap((n) =>
    n.kind === 'module' ? [n.path] : [],
  );
  return ok({ snapshot: snapshot.value, areaMap: buildAreaMap(paths, config.value) });
}

/** The area config at the head gives the one area map of the diff (ADR 0009). */
export async function diffCommand<Program>(
  deps: AnalysisDeps<Program>,
  base: string,
  head: string,
  options: Options,
): Promise<Result<Diff, PortError>> {
  const [baseSnapshot, headSnapshot, config] = await Promise.all([
    takeSnapshot(deps, base, options),
    takeSnapshot(deps, head, options),
    readAreaConfig(deps.repo, head),
  ]);
  if (!baseSnapshot.ok) return baseSnapshot;
  if (!headSnapshot.ok) return headSnapshot;
  if (!config.ok) return config;
  const changes = await deps.repo.changes(
    baseSnapshot.value.commit,
    headSnapshot.value.commit,
  );
  if (!changes.ok) return err(changes.error);
  return ok(
    diffSnapshots({
      base: baseSnapshot.value,
      head: headSnapshot.value,
      changes: changes.value,
      areaConfig: config.value,
    }),
  );
}
