/**
 * Definition-level analysis: which definitions get emitted, which ones are
 * async, and in what order the bundle lists them.
 */

import type {
  Definition,
  DefinitionId,
  DefinitionIndex,
  Project,
} from '../../core/types';

/** Definitions that get a generated file: every user definition, plus all
 * library definitions any of them (transitively) references. */
export function emittedDefinitions(
  project: Project,
  index: DefinitionIndex,
): Definition[] {
  const ids = new Set<DefinitionId>(Object.keys(project.definitions));
  const stack = [...ids];
  while (stack.length) {
    const def = index.get(stack.pop()!);
    if (!def || def.kind !== 'graph') continue;
    for (const n of def.body.nodes) {
      if (!(n.kind === 'call' || n.kind === 'fnref') || !n.defId) continue;
      if (ids.has(n.defId) || !index.get(n.defId)) continue;
      ids.add(n.defId);
      stack.push(n.defId);
    }
  }
  return [...ids]
    .map((id) => index.get(id)!)
    .filter(Boolean)
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

export function directDeps(def: Definition, index: DefinitionIndex): DefinitionId[] {
  if (def.kind !== 'graph') return [];
  const deps = new Set<DefinitionId>();
  for (const n of def.body.nodes) {
    if ((n.kind === 'call' || n.kind === 'fnref') && n.defId && index.get(n.defId)) {
      deps.add(n.defId);
    }
  }
  return [...deps];
}

export function computeAsyncDefs(defs: Definition[]): Set<DefinitionId> {
  const asyncSet = new Set<DefinitionId>();
  for (const d of defs) {
    if (d.kind === 'code' && d.isAsync) asyncSet.add(d.id);
  }
  // Only *calls* propagate asyncness; a bare fnref does not await.
  const callsAsync = (d: Definition): boolean =>
    d.kind === 'graph' &&
    d.body.nodes.some(
      (n) => n.kind === 'call' && n.defId !== undefined && asyncSet.has(n.defId),
    );
  let changed = true;
  while (changed) {
    changed = false;
    for (const d of defs) {
      if (asyncSet.has(d.id) || !callsAsync(d)) continue;
      asyncSet.add(d.id);
      changed = true;
    }
  }
  return asyncSet;
}

const byName = (a: Definition, b: Definition): number =>
  a.name.localeCompare(b.name) || a.id.localeCompare(b.id);

interface DependencyGraph {
  remainingDeps: Map<DefinitionId, Set<DefinitionId>>;
  dependents: Map<DefinitionId, DefinitionId[]>;
}

function buildDependencyGraph(
  defs: Definition[],
  index: DefinitionIndex,
): DependencyGraph {
  const inSet = new Set(defs.map((d) => d.id));
  const remainingDeps = new Map<DefinitionId, Set<DefinitionId>>();
  const dependents = new Map<DefinitionId, DefinitionId[]>();
  for (const d of defs) {
    const deps = directDeps(d, index).filter((id) => inSet.has(id) && id !== d.id);
    remainingDeps.set(d.id, new Set(deps));
    for (const dep of deps) {
      const list = dependents.get(dep) ?? [];
      list.push(d.id);
      dependents.set(dep, list);
    }
  }
  return { remainingDeps, dependents };
}

/** Insert `d` into the sorted `ready` queue. */
function insertSorted(ready: Definition[], d: Definition): void {
  const i = ready.findIndex((r) => byName(d, r) < 0);
  if (i === -1) ready.push(d);
  else ready.splice(i, 0, d);
}

/** Dependency order (callees before callers), deterministic. */
export function dependencyOrder(
  defs: Definition[],
  index: DefinitionIndex,
): Definition[] {
  const { remainingDeps, dependents } = buildDependencyGraph(defs, index);
  const defById = new Map(defs.map((d) => [d.id, d]));
  const ready = defs.filter((d) => remainingDeps.get(d.id)!.size === 0).sort(byName);
  const out: Definition[] = [];
  while (ready.length) {
    const d = ready.shift()!;
    out.push(d);
    for (const depId of dependents.get(d.id) ?? []) {
      const deps = remainingDeps.get(depId)!;
      deps.delete(d.id);
      if (deps.size === 0) insertSorted(ready, defById.get(depId)!);
    }
  }
  // Recursive definitions form a call cycle, so Kahn's algorithm leaves them
  // as stragglers. Append them in the caller's (name-sorted) order — the
  // bundle emits function *declarations*, which hoist, so mutual references
  // resolve regardless of position.
  for (const d of defs) if (!out.includes(d)) out.push(d);
  return out;
}
