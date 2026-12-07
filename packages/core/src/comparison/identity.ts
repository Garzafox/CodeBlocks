/**
 * Identity: which node of the base is the same thing as which node of the head (ADR 0009, section 7).
 * It comes from git renames, from git copies whose source became a shim, and from
 * Convex functions whose module moved. Other nodes keep their id.
 */

import type { GitChanges } from '../analysis';
import { compare } from '../analysis';
import {
  functionId,
  moduleId,
  type ModuleMove,
  type ModuleNode,
  type Snapshot,
} from '../schema';

export interface Identity {
  /** The id of each base node that exists in the head, mapped to its id in the head. */
  nodes: Map<string, string>;
  /** The path of each base module that exists in the head, mapped to its path in the head. */
  paths: Map<string, string>;
  moves: ModuleMove[];
  /** The id of each shim in the head, mapped to the id of the module that it re-exports. */
  shims: Map<string, string>;
}

const modulesByPath = (snapshot: Snapshot): Map<string, ModuleNode> =>
  new Map(
    snapshot.nodes.flatMap((node) =>
      node.kind === 'module' ? [[node.path, node] as const] : [],
    ),
  );

function linkRenames(
  paths: Map<string, string>,
  changes: GitChanges,
  base: ReadonlyMap<string, ModuleNode>,
  head: ReadonlyMap<string, ModuleNode>,
): void {
  for (const { from, to } of changes.renames) {
    if (base.has(from) && head.has(to)) paths.set(from, to);
  }
}

/** A copy is a move when its source is, in the head, a module that only re-exports its target. */
function linkShims(
  paths: Map<string, string>,
  changes: GitChanges,
  base: ReadonlyMap<string, ModuleNode>,
  head: ReadonlyMap<string, ModuleNode>,
): Map<string, string> {
  const shims = new Map<string, string>();
  for (const { from, to } of changes.copies) {
    const oldModule = head.get(from);
    const isShim = oldModule?.reexports.includes(moduleId(to)) === true;
    if (!isShim || !base.has(from) || !head.has(to) || paths.has(from)) continue;
    paths.set(from, to);
    shims.set(moduleId(from), moduleId(to));
  }
  return shims;
}

function linkSamePaths(
  paths: Map<string, string>,
  base: ReadonlyMap<string, ModuleNode>,
  head: ReadonlyMap<string, ModuleNode>,
): void {
  const taken = new Set(paths.values());
  for (const path of base.keys()) {
    if (!paths.has(path) && head.has(path) && !taken.has(path)) paths.set(path, path);
  }
}

function linkNodes(
  base: Snapshot,
  head: Snapshot,
  paths: ReadonlyMap<string, string>,
): Map<string, string> {
  const headIds = new Set(head.nodes.map((node) => node.id));
  const nodes = new Map<string, string>();
  for (const node of base.nodes) {
    let target = node.id;
    if (node.kind === 'module') target = moduleId(paths.get(node.path) ?? '');
    else if (node.kind === 'function') {
      const path = paths.get(node.module);
      target = path === undefined ? '' : functionId(path, node.name);
    }
    if (headIds.has(target)) nodes.set(node.id, target);
  }
  return nodes;
}

export function findIdentity(
  base: Snapshot,
  head: Snapshot,
  changes: GitChanges,
): Identity {
  const baseModules = modulesByPath(base);
  const headModules = modulesByPath(head);
  const paths = new Map<string, string>();
  linkRenames(paths, changes, baseModules, headModules);
  const shims = linkShims(paths, changes, baseModules, headModules);
  linkSamePaths(paths, baseModules, headModules);
  const moves = [...paths]
    .filter(([from, to]) => from !== to)
    .map(([from, to]) => ({ from, to, shim: shims.has(moduleId(from)) }))
    .sort((a, b) => compare(a.from, b.from));
  return { nodes: linkNodes(base, head, paths), paths, moves, shims };
}
