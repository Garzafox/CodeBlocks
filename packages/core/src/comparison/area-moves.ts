/**
 * Area moves, and the area renames and merges that follow from them (ADR 0009, section 6).
 */

import { compare, type AreaOf } from '../analysis';
import type { AreaChange, AreaMove } from '../schema';

/** The share of the moved modules of an area that must go to one area, for a rename or a merge. */
const DOMINANT_SHARE = 0.6;

export function findAreaMoves(
  paths: ReadonlyMap<string, string>,
  areaOf: AreaOf,
): AreaMove[] {
  const moves: AreaMove[] = [];
  for (const [from, to] of paths) {
    const before = areaOf(from);
    const after = areaOf(to);
    if (before !== after) moves.push({ path: to, from: before, to: after });
  }
  return moves.sort((a, b) => compare(a.path, b.path));
}

function countByTarget(moves: readonly AreaMove[]): Map<string, Map<string, number>> {
  const byArea = new Map<string, Map<string, number>>();
  for (const move of moves) {
    const targets = byArea.get(move.from) ?? new Map<string, number>();
    targets.set(move.to, (targets.get(move.to) ?? 0) + 1);
    byArea.set(move.from, targets);
  }
  return byArea;
}

function dominant(targets: ReadonlyMap<string, number>): [string, number] | undefined {
  const total = [...targets.values()].reduce((sum, n) => sum + n, 0);
  const best = [...targets].sort((a, b) => b[1] - a[1] || compare(a[0], b[0]))[0];
  return best[1] >= total * DOMINANT_SHARE ? best : undefined;
}

export interface AreaSets {
  base: ReadonlySet<string>;
  /** The areas of the modules of the head. A shim does not count. */
  head: ReadonlySet<string>;
}

/**
 * An area that is gone from the head was renamed if its modules went to one new area.
 * It was merged if they went to an area that existed in the base,
 * or if another gone area went to the same area.
 */
export function findAreaChanges(
  moves: readonly AreaMove[],
  areas: AreaSets,
): AreaChange[] {
  const candidates: AreaChange[] = [];
  for (const [from, targets] of countByTarget(moves)) {
    const best = areas.head.has(from) ? undefined : dominant(targets);
    if (best) candidates.push({ kind: 'rename', from, to: best[0], modules: best[1] });
  }
  const goingTo = new Map<string, number>();
  for (const { to } of candidates) goingTo.set(to, (goingTo.get(to) ?? 0) + 1);
  return candidates
    .map((change) =>
      areas.base.has(change.to) || (goingTo.get(change.to) ?? 0) > 1
        ? { ...change, kind: 'merge' as const }
        : change,
    )
    .sort((a, b) => compare(a.from, b.from));
}
