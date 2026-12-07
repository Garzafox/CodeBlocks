import type { AreaEdge, Diff } from '@codeblocks/core/schema';
import type { SnapshotReport } from './commands';

export const LIST_LIMIT = 20;

function list<T>(
  title: string,
  items: readonly T[],
  line: (item: T) => string,
): string[] {
  if (items.length === 0) return [];
  const shown = items.slice(0, LIST_LIMIT).map((item) => `  ${line(item)}`);
  const rest = items.length - shown.length;
  return [title, ...shown, ...(rest > 0 ? [`  ... and ${rest} more`] : [])];
}

const edgeLine = (sign: string) => (e: AreaEdge) =>
  `${sign} ${e.from} -> ${e.to} (${e.kind} x${e.count})`;

export function formatSnapshot({ snapshot, areaMap }: SnapshotReport): string {
  const count = (kind: string) => snapshot.nodes.filter((n) => n.kind === kind).length;
  const kinds = new Map<string, number>();
  for (const edge of snapshot.edges)
    kinds.set(edge.kind, (kinds.get(edge.kind) ?? 0) + 1);
  const areas = new Set(areaMap.modules.map((m) => m.area));
  return [
    `snapshot ${snapshot.ref} (${snapshot.commit.slice(0, 7)})`,
    `modules ${count('module')}, external packages ${count('external')}, areas ${areas.size}`,
    `functions ${count('function')}, tables ${count('table')}, routes ${count('route')}`,
    `edges ${snapshot.edges.length} (${[...kinds].map(([k, n]) => `${k} ${n}`).join(', ')})`,
    '',
  ].join('\n');
}

export function formatDiff(diff: Diff): string {
  const { modules, areaEdges } = diff;
  const shims = modules.moved.filter((m) => m.shim).length;
  return [
    `diff ${diff.base.ref}..${diff.head.ref}`,
    `modules +${modules.added.length} -${modules.removed.length} moved ${modules.moved.length} (shims ${shims})`,
    ...list('moves:', diff.moveGroups, (g) => `${g.from} -> ${g.to} x${g.count}`),
    ...list(
      'areas:',
      diff.areaChanges,
      (c) => `${c.kind} ${c.from} -> ${c.to} (${c.modules})`,
    ),
    `area edges +${areaEdges.added.length} -${areaEdges.removed.length} changed ${areaEdges.changed.length}`,
    ...list('added edges:', areaEdges.added, edgeLine('+')),
    ...list('removed edges:', areaEdges.removed, edgeLine('-')),
    ...list(
      'changed edges:',
      areaEdges.changed,
      (e) => `${e.from} -> ${e.to} (${e.kind} ${e.base} -> ${e.head})`,
    ),
    ...list('external packages that changed areas:', diff.externals, (x) =>
      [
        x.name,
        x.left.length ? `left [${x.left.join(', ')}]` : '',
        x.entered.length ? `now in [${x.entered.join(', ')}]` : '',
      ]
        .filter(Boolean)
        .join(' '),
    ),
    `functions +${diff.functions.added.length} -${diff.functions.removed.length} moved ${diff.functions.moved.length}`,
    '',
  ].join('\n');
}
