import { describe, expect, it } from 'vitest';
import { readImportAliases, readWorkspaces } from './manifest';
import { createResolver } from './resolver';

const paths = new Set([
  'src/a.ts',
  'src/b.ts',
  'src/lib/index.ts',
  'src/util.svelte',
  'src/lib/x.ts',
  'packages/core/src/modeling/index.ts',
  'packages/core/src/main.ts',
]);

const files = new Map([
  ['package.json', JSON.stringify({ imports: { '#lib/*': './src/lib/*' } })],
  [
    'packages/core/package.json',
    JSON.stringify({
      name: '@x/core',
      exports: {
        './modeling': { types: './t.d.ts', import: './src/modeling/index.ts' },
      },
      main: './src/main.ts',
    }),
  ],
]);

const resolve = createResolver(paths, {
  aliases: [{ pattern: '@/*', targets: ['src/*'] }, ...readImportAliases(files)],
  workspaces: readWorkspaces(files),
});

describe('resolver', () => {
  it('resolves a relative path with an extension, an index or a js suffix', () => {
    expect(resolve('src/a.ts', './b')).toEqual({ kind: 'module', path: 'src/b.ts' });
    expect(resolve('src/a.ts', './lib')).toEqual({
      kind: 'module',
      path: 'src/lib/index.ts',
    });
    expect(resolve('src/a.ts', './b.js')).toEqual({ kind: 'module', path: 'src/b.ts' });
    expect(resolve('src/a.ts', './util.svelte')).toEqual({
      kind: 'module',
      path: 'src/util.svelte',
    });
  });

  it('removes a query from the specifier', () => {
    expect(resolve('src/a.ts', './b?worker')).toEqual({
      kind: 'module',
      path: 'src/b.ts',
    });
  });

  it('resolves a tsconfig alias and a package.json import', () => {
    expect(resolve('src/a.ts', '@/b')).toEqual({ kind: 'module', path: 'src/b.ts' });
    expect(resolve('src/a.ts', '#lib/x')).toEqual({
      kind: 'module',
      path: 'src/lib/x.ts',
    });
  });

  it('resolves a workspace package through its exports map and its main field', () => {
    expect(resolve('src/a.ts', '@x/core/modeling')).toEqual({
      kind: 'module',
      path: 'packages/core/src/modeling/index.ts',
    });
    expect(resolve('src/a.ts', '@x/core')).toEqual({
      kind: 'module',
      path: 'packages/core/src/main.ts',
    });
    expect(resolve('src/a.ts', '@x/core/missing').kind).toBe('unresolved');
  });

  it('names an external package, scoped or not, or a node built-in', () => {
    expect(resolve('src/a.ts', 'fflate/browser')).toEqual({
      kind: 'external',
      name: 'fflate',
    });
    expect(resolve('src/a.ts', '@xyflow/svelte/dist/x')).toEqual({
      kind: 'external',
      name: '@xyflow/svelte',
    });
    expect(resolve('src/a.ts', 'node:fs/promises')).toEqual({
      kind: 'external',
      name: 'node:fs/promises',
    });
  });

  it('gives unresolved for a relative path with no module', () => {
    expect(resolve('src/a.ts', './style.css').kind).toBe('unresolved');
    expect(resolve('src/a.ts', '@/missing').kind).toBe('unresolved');
  });

  it('ignores a broken package.json', () => {
    expect(readWorkspaces(new Map([['a/package.json', '{']]))).toEqual([]);
  });
});
