import { describe, expect, it } from 'vitest';
import { findIdentity } from './identity';
import { snapshotOf } from './fixtures';
import { functionId, moduleId } from '../schema';

const fn = (modulePath: string, name: string) => ({
  id: functionId(modulePath, name),
  kind: 'function' as const,
  module: modulePath,
  name,
  functionKind: 'query' as const,
  visibility: 'public' as const,
});

describe('identity', () => {
  it('links a module that git renamed', () => {
    const base = snapshotOf({ 'a.ts': {} });
    const head = snapshotOf({ 'b/a.ts': {} });
    const identity = findIdentity(base, head, {
      renames: [{ from: 'a.ts', to: 'b/a.ts' }],
      copies: [],
    });
    expect(identity.nodes.get(moduleId('a.ts'))).toBe(moduleId('b/a.ts'));
    expect(identity.moves).toEqual([{ from: 'a.ts', to: 'b/a.ts', shim: false }]);
  });

  it('links a module that has the same path in both snapshots', () => {
    const both = snapshotOf({ 'a.ts': {} });
    const identity = findIdentity(both, both, { renames: [], copies: [] });
    expect(identity.nodes.get(moduleId('a.ts'))).toBe(moduleId('a.ts'));
    expect(identity.moves).toEqual([]);
  });

  it('ignores a rename whose target is not a module of the head', () => {
    const identity = findIdentity(snapshotOf({ 'a.ts': {} }), snapshotOf({}), {
      renames: [{ from: 'a.ts', to: 'a.css' }],
      copies: [],
    });
    expect(identity.nodes.size).toBe(0);
  });

  it('links a copy whose source became a shim of the target', () => {
    const base = snapshotOf({ 'old/a.ts': {} });
    const head = snapshotOf({
      'old/a.ts': { reexports: ['new/a.ts'] },
      'new/a.ts': {},
    });
    const identity = findIdentity(base, head, {
      renames: [],
      copies: [{ from: 'old/a.ts', to: 'new/a.ts' }],
    });
    expect(identity.nodes.get(moduleId('old/a.ts'))).toBe(moduleId('new/a.ts'));
    expect(identity.moves).toEqual([{ from: 'old/a.ts', to: 'new/a.ts', shim: true }]);
    expect(identity.shims).toEqual(
      new Map([[moduleId('old/a.ts'), moduleId('new/a.ts')]]),
    );
  });

  it('does not link a copy whose source is not a shim', () => {
    const base = snapshotOf({ 'old/a.ts': {} });
    const head = snapshotOf({ 'old/a.ts': {}, 'new/a.ts': {} });
    const identity = findIdentity(base, head, {
      renames: [],
      copies: [{ from: 'old/a.ts', to: 'new/a.ts' }],
    });
    expect(identity.nodes.get(moduleId('old/a.ts'))).toBe(moduleId('old/a.ts'));
    expect(identity.shims.size).toBe(0);
  });

  it('does not take a barrel for a shim without a copy', () => {
    const base = snapshotOf({ 'index.ts': {}, 'a.ts': {} });
    const head = snapshotOf({ 'index.ts': { reexports: ['a.ts'] }, 'a.ts': {} });
    expect(findIdentity(base, head, { renames: [], copies: [] }).shims.size).toBe(0);
  });

  it('links a Convex function whose module moved, and a table by its id', () => {
    const table = { id: 'table:posts', kind: 'table' as const, name: 'posts' };
    const base = snapshotOf(
      { 'convex/a.ts': {} },
      { nodes: [fn('convex/a.ts', 'list'), fn('convex/a.ts', 'gone'), table] },
    );
    const head = snapshotOf(
      { 'convex/posts/a.ts': {} },
      { nodes: [fn('convex/posts/a.ts', 'list'), table] },
    );
    const identity = findIdentity(base, head, {
      renames: [{ from: 'convex/a.ts', to: 'convex/posts/a.ts' }],
      copies: [],
    });
    expect(identity.nodes.get(functionId('convex/a.ts', 'list'))).toBe(
      functionId('convex/posts/a.ts', 'list'),
    );
    expect(identity.nodes.has(functionId('convex/a.ts', 'gone'))).toBe(false);
    expect(identity.nodes.get('table:posts')).toBe('table:posts');
  });
});
