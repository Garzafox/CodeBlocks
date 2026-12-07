import { compare } from '../analysis';
import type { Diff, Snapshot } from '../schema';
import type { Identity } from './identity';

const functionIds = (snapshot: Snapshot): string[] =>
  snapshot.nodes.flatMap((node) => (node.kind === 'function' ? [node.id] : []));

export function diffFunctions(
  base: Snapshot,
  head: Snapshot,
  identity: Identity,
): Diff['functions'] {
  const headIds = new Set(functionIds(head));
  const baseIds = functionIds(base);
  const linked = new Set(baseIds.filter((id) => identity.nodes.has(id)));
  const images = new Set([...linked].map((id) => identity.nodes.get(id)));
  return {
    added: functionIds(head)
      .filter((id) => !images.has(id))
      .sort(compare),
    removed: baseIds.filter((id) => !linked.has(id) && !headIds.has(id)).sort(compare),
    moved: [...linked]
      .flatMap((from) => {
        const to = identity.nodes.get(from) ?? from;
        return to === from ? [] : [{ from, to }];
      })
      .sort((a, b) => compare(a.from, b.from)),
  };
}
