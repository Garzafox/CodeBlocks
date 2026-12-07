/**
 * The diff of two snapshots, under one area map (ADR 0009, sections 6 and 7).
 */

import { compare, createAreaOf, type AreaOf, type GitChanges } from '../analysis';
import {
  SCHEMA_VERSION,
  moduleId,
  type AreaConfig,
  type Diff,
  type ExternalChange,
  type Snapshot,
  type SnapshotNode,
} from '../schema';
import { findAreaChanges, findAreaMoves } from './area-moves';
import { countAreaEdges, diffAreaEdges, externalAreas, type SideView } from './edges';
import { diffFunctions } from './functions';
import { findIdentity, type Identity } from './identity';
import { groupMoves } from './moves';

export interface DiffInput {
  base: Snapshot;
  head: Snapshot;
  changes: GitChanges;
  /** The area config at the head. Both sides use it. */
  areaConfig: AreaConfig | undefined;
}

const modulePaths = (snapshot: Snapshot): string[] =>
  snapshot.nodes.flatMap((node) => (node.kind === 'module' ? [node.path] : []));

const sorted = (values: Iterable<string>): string[] => [...values].sort(compare);

function endpointFor(areaOf: AreaOf, pathOf: (path: string) => string) {
  return (node: SnapshotNode): string | undefined => {
    switch (node.kind) {
      case 'module':
        return areaOf(pathOf(node.path));
      case 'function':
      case 'route':
        return areaOf(pathOf(node.module));
      case 'table':
        return node.id;
      case 'external':
        return undefined;
    }
  };
}

function views(
  input: DiffInput,
  identity: Identity,
  areaOf: AreaOf,
): { base: SideView; head: SideView } {
  const base: SideView = {
    snapshot: input.base,
    endpointOf: endpointFor(areaOf, (path) => identity.paths.get(path) ?? path),
  };
  const head: SideView = {
    snapshot: input.head,
    endpointOf: endpointFor(areaOf, (path) => path),
    skipFrom: new Set(identity.shims.keys()),
    redirect: identity.shims,
  };
  return { base, head };
}

function diffExternals(base: SideView, head: SideView): ExternalChange[] {
  const before = externalAreas(base);
  const after = externalAreas(head);
  const changes: ExternalChange[] = [];
  for (const name of new Set([...before.keys(), ...after.keys()])) {
    const was = before.get(name) ?? new Set<string>();
    const now = after.get(name) ?? new Set<string>();
    const left = sorted([...was].filter((area) => !now.has(area)));
    const entered = sorted([...now].filter((area) => !was.has(area)));
    if (left.length > 0 || entered.length > 0) changes.push({ name, left, entered });
  }
  return changes.sort((a, b) => compare(a.name, b.name));
}

function diffModules(input: DiffInput, identity: Identity): Diff['modules'] {
  const present = new Set(identity.paths.values());
  const shimPaths = new Set(
    [...identity.shims.keys()].map((id) => id.slice(moduleId('').length)),
  );
  return {
    added: sorted(
      modulePaths(input.head).filter(
        (path) => !present.has(path) && !shimPaths.has(path),
      ),
    ),
    removed: sorted(modulePaths(input.base).filter((path) => !identity.paths.has(path))),
    moved: identity.moves,
  };
}

export function diffSnapshots(input: DiffInput): Diff {
  const identity = findIdentity(input.base, input.head, input.changes);
  const areaOf = createAreaOf(input.areaConfig);
  const side = views(input, identity, areaOf);
  const areaMoves = findAreaMoves(identity.paths, areaOf);
  const shimPaths = new Set(identity.moves.filter((m) => m.shim).map((m) => m.from));
  const areaChanges = findAreaChanges(areaMoves, {
    base: new Set(modulePaths(input.base).map(areaOf)),
    head: new Set(
      modulePaths(input.head)
        .filter((p) => !shimPaths.has(p))
        .map(areaOf),
    ),
  });
  return {
    schemaVersion: SCHEMA_VERSION,
    kind: 'diff',
    base: { ref: input.base.ref, commit: input.base.commit },
    head: { ref: input.head.ref, commit: input.head.commit },
    modules: diffModules(input, identity),
    moveGroups: groupMoves(identity.moves),
    areaMoves,
    areaChanges,
    areaEdges: diffAreaEdges(countAreaEdges(side.base), countAreaEdges(side.head)),
    externals: diffExternals(side.base, side.head),
    functions: diffFunctions(input.base, input.head, identity),
  };
}
