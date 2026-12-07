import { describe, expect, it } from 'vitest';
import { diffSnapshots } from './diff';
import { snapshotOf } from './fixtures';
import { functionId, parseDiff, type Snapshot } from '../schema';
import type { GitChanges } from '../analysis';

const none: GitChanges = { renames: [], copies: [] };

const moveAll = (from: string, to: string, paths: string[]): GitChanges => ({
  renames: paths.map((p) => ({ from: `${from}${p}`, to: `${to}${p}` })),
  copies: [],
});

const run = (
  base: Snapshot,
  head: Snapshot,
  changes: GitChanges = none,
  areaConfig = undefined as Parameters<typeof diffSnapshots>[0]['areaConfig'],
) => diffSnapshots({ base, head, changes, areaConfig });

describe('a pure move', () => {
  const base = snapshotOf({
    'src/a/x.ts': {},
    'src/a/y.ts': { imports: ['src/a/x.ts'] },
    'src/b/z.ts': { imports: ['src/a/y.ts'], externals: ['fflate'] },
  });
  const head = snapshotOf({
    'packages/core/src/a/x.ts': {},
    'packages/core/src/a/y.ts': { imports: ['packages/core/src/a/x.ts'] },
    'packages/core/src/b/z.ts': {
      imports: ['packages/core/src/a/y.ts'],
      externals: ['fflate'],
    },
  });
  const changes = moveAll('src/', 'packages/core/src/', ['a/x.ts', 'a/y.ts', 'b/z.ts']);

  it('reports the moves, grouped by prefix', () => {
    const diff = run(base, head, changes);
    expect(diff.modules.moved).toHaveLength(3);
    expect(diff.modules.added).toEqual([]);
    expect(diff.modules.removed).toEqual([]);
    expect(diff.moveGroups).toEqual([{ from: './', to: 'packages/core/', count: 3 }]);
  });

  it('reports the area renames and no changed edges', () => {
    const diff = run(base, head, changes);
    expect(diff.areaChanges).toEqual([
      { kind: 'rename', from: 'src/a', to: 'core/a', modules: 2 },
      { kind: 'rename', from: 'src/b', to: 'core/b', modules: 1 },
    ]);
    expect(diff.areaMoves).toHaveLength(3);
    expect(diff.areaEdges).toEqual({ added: [], removed: [], changed: [] });
    expect(diff.externals).toEqual([]);
  });

  it('shows no area move when the area config puts both paths in one area', () => {
    const config = {
      schemaVersion: 1 as const,
      areas: [
        { glob: '**/a/**', area: 'a' },
        { glob: '**/b/**', area: 'b' },
      ],
    };
    const diff = run(base, head, changes, config);
    expect(diff.areaMoves).toEqual([]);
    expect(diff.areaChanges).toEqual([]);
  });
});

describe('shims', () => {
  const base = snapshotOf({
    'old/a.ts': { externals: ['fflate'] },
    'src/c.ts': { imports: ['old/a.ts'] },
  });
  const head = snapshotOf({
    'old/a.ts': { reexports: ['new/a.ts'], imports: ['new/a.ts'] },
    'new/a.ts': { externals: ['fflate'] },
    'src/c.ts': { imports: ['old/a.ts'] },
  });
  const changes: GitChanges = {
    renames: [],
    copies: [{ from: 'old/a.ts', to: 'new/a.ts' }],
  };

  it('reports a move plus a shim as a move, not as an added module', () => {
    const diff = run(base, head, changes);
    expect(diff.modules.moved).toEqual([
      { from: 'old/a.ts', to: 'new/a.ts', shim: true },
    ]);
    expect(diff.modules.added).toEqual([]);
    expect(diff.modules.removed).toEqual([]);
  });

  it('does not count the edges of a shim, and sends an edge to a shim to its target', () => {
    const diff = run(base, head, changes);
    expect(diff.areaEdges).toEqual({ added: [], removed: [], changed: [] });
  });
});

describe('areas', () => {
  it('reports a merge when areas move into an area that existed', () => {
    const base = snapshotOf({ 'a/x.ts': {}, 'b/y.ts': {}, 'c/z.ts': {} });
    const head = snapshotOf({ 'c/x.ts': {}, 'c/y.ts': {}, 'c/z.ts': {} });
    const diff = run(base, head, {
      renames: [
        { from: 'a/x.ts', to: 'c/x.ts' },
        { from: 'b/y.ts', to: 'c/y.ts' },
      ],
      copies: [],
    });
    expect(diff.areaChanges).toEqual([
      { kind: 'merge', from: 'a', to: 'c', modules: 1 },
      { kind: 'merge', from: 'b', to: 'c', modules: 1 },
    ]);
  });

  it('reports no area change when only some modules leave an area that stays', () => {
    const base = snapshotOf({ 'a/x.ts': {}, 'a/y.ts': {} });
    const head = snapshotOf({ 'a/x.ts': {}, 'b/y.ts': {} });
    const diff = run(base, head, {
      renames: [{ from: 'a/y.ts', to: 'b/y.ts' }],
      copies: [],
    });
    expect(diff.areaMoves).toEqual([{ path: 'b/y.ts', from: 'a', to: 'b' }]);
    expect(diff.areaChanges).toEqual([]);
  });
});

describe('edges between areas', () => {
  it('reports added edges, removed edges and count changes', () => {
    const base = snapshotOf({
      'a/1.ts': { imports: ['b/1.ts', 'c/1.ts'] },
      'a/2.ts': { imports: ['b/1.ts'] },
      'b/1.ts': {},
      'c/1.ts': {},
    });
    const head = snapshotOf({
      'a/1.ts': { imports: ['b/1.ts', 'd/1.ts'] },
      'a/2.ts': {},
      'b/1.ts': {},
      'c/1.ts': {},
      'd/1.ts': {},
    });
    const diff = run(base, head);
    expect(diff.areaEdges.added).toEqual([
      { from: 'a', to: 'd', kind: 'import', count: 1 },
    ]);
    expect(diff.areaEdges.removed).toEqual([
      { from: 'a', to: 'c', kind: 'import', count: 1 },
    ]);
    expect(diff.areaEdges.changed).toEqual([
      { from: 'a', to: 'b', kind: 'import', base: 2, head: 1 },
    ]);
    expect(diff.modules.added).toEqual(['d/1.ts']);
  });

  it('ignores an edge inside one area', () => {
    const base = snapshotOf({ 'a/1.ts': {}, 'a/2.ts': {} });
    const head = snapshotOf({ 'a/1.ts': { imports: ['a/2.ts'] }, 'a/2.ts': {} });
    expect(run(base, head).areaEdges).toEqual({ added: [], removed: [], changed: [] });
  });

  it('gives a removed module the area of its base path', () => {
    const base = snapshotOf({ 'a/1.ts': { imports: ['b/1.ts'] }, 'b/1.ts': {} });
    const head = snapshotOf({ 'b/1.ts': {} });
    const diff = run(base, head);
    expect(diff.modules.removed).toEqual(['a/1.ts']);
    expect(diff.areaEdges.removed).toEqual([
      { from: 'a', to: 'b', kind: 'import', count: 1 },
    ]);
  });
});

describe('external packages', () => {
  it('reports a package that changed areas', () => {
    const base = snapshotOf({
      'domain/a.ts': { externals: ['typescript'] },
      'x/b.ts': {},
    });
    const head = snapshotOf({
      'domain/a.ts': {},
      'adapters/t.ts': { externals: ['typescript'] },
      'x/b.ts': {},
    });
    expect(run(base, head).externals).toEqual([
      { name: 'typescript', left: ['domain'], entered: ['adapters'] },
    ]);
  });
});

describe('functions', () => {
  const fn = (modulePath: string, name: string) => ({
    id: functionId(modulePath, name),
    kind: 'function' as const,
    module: modulePath,
    name,
    functionKind: 'query' as const,
    visibility: 'public' as const,
  });

  it('reports moved, added and removed Convex functions', () => {
    const base = snapshotOf(
      { 'convex/a.ts': {} },
      { nodes: [fn('convex/a.ts', 'list'), fn('convex/a.ts', 'old')] },
    );
    const head = snapshotOf(
      { 'convex/posts/a.ts': {} },
      { nodes: [fn('convex/posts/a.ts', 'list'), fn('convex/posts/a.ts', 'fresh')] },
    );
    const diff = run(base, head, {
      renames: [{ from: 'convex/a.ts', to: 'convex/posts/a.ts' }],
      copies: [],
    });
    expect(diff.functions).toEqual({
      added: ['function:convex/posts/a.ts#fresh'],
      removed: ['function:convex/a.ts#old'],
      moved: [
        { from: 'function:convex/a.ts#list', to: 'function:convex/posts/a.ts#list' },
      ],
    });
  });
});

describe('the document', () => {
  it('is valid, and the same input gives the same JSON', () => {
    const base = snapshotOf({ 'a/x.ts': { imports: ['b/y.ts'] }, 'b/y.ts': {} });
    const head = snapshotOf({
      'a/x.ts': {},
      'b/y.ts': {},
      'c/z.ts': { imports: ['a/x.ts'] },
    });
    const text = JSON.stringify(run(base, head));
    expect(parseDiff(text).ok).toBe(true);
    expect(JSON.stringify(run(base, head))).toBe(text);
    expect(JSON.parse(text)).toMatchObject({ kind: 'diff', schemaVersion: 1 });
  });
});
