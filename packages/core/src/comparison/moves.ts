import { compare } from '../analysis';
import type { ModuleMove, MoveGroup } from '../schema';

function prefixesOf(move: ModuleMove): { from: string; to: string } {
  const from = move.from.split('/');
  const to = move.to.split('/');
  let shared = 0;
  while (
    shared < Math.min(from.length, to.length) &&
    from[from.length - 1 - shared] === to[to.length - 1 - shared]
  ) {
    shared++;
  }
  if (shared === 0) return { from: move.from, to: move.to };
  const cut = (parts: string[]): string => {
    const prefix = parts.slice(0, parts.length - shared).join('/');
    return prefix === '' ? './' : `${prefix}/`;
  };
  return { from: cut(from), to: cut(to) };
}

export function groupMoves(moves: readonly ModuleMove[]): MoveGroup[] {
  const groups = new Map<string, MoveGroup>();
  for (const move of moves) {
    const { from, to } = prefixesOf(move);
    const key = `${from}\u0000${to}`;
    const group = groups.get(key) ?? { from, to, count: 0 };
    groups.set(key, { ...group, count: group.count + 1 });
  }
  return [...groups.values()].sort(
    (a, b) => b.count - a.count || compare(a.from, b.from) || compare(a.to, b.to),
  );
}
