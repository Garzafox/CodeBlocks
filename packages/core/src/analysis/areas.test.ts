import { describe, expect, it } from 'vitest';
import { buildAreaMap, createAreaOf, defaultArea, areaGroup } from '.';
import { compileGlob } from './glob';

describe('glob', () => {
  const cases: [string, string, boolean][] = [
    ['convex/**', 'convex/a.ts', true],
    ['convex/**', 'convex/billing/a.ts', true],
    ['convex/**', 'src/convex/a.ts', false],
    ['**/convex/**', 'apps/web/convex/a.ts', true],
    ['src/*.ts', 'src/a.ts', true],
    ['src/*.ts', 'src/x/a.ts', false],
    ['src/a?.ts', 'src/ab.ts', true],
    ['src/a.ts', 'src/aXts', false],
    ['src/(group)/**', 'src/(group)/a.ts', true],
  ];
  it.each(cases)('%s on %s is %s', (glob, path, expected) => {
    expect(compileGlob(glob)(path)).toBe(expected);
  });
});

describe('default area', () => {
  const cases: [string, string][] = [
    ['index.ts', '(root)'],
    ['src/main.ts', 'src'],
    ['src/editor/ui/panels/a.svelte', 'src/editor/ui'],
    ['packages/core/src/modeling/types.ts', 'core/modeling'],
    ['packages/core/src/index.ts', 'core'],
    ['packages/cli/bin/run.mjs', 'packages/cli/bin'],
    ['convex/billing/stripe/webhook.ts', 'convex/billing/stripe'],
    ['convex/a/b/c/d.ts', 'convex/a/b'],
  ];
  it.each(cases)('%s has the area %s', (path, area) => {
    expect(defaultArea(path)).toBe(area);
  });

  it('depends on the path only', () => {
    expect(defaultArea('src/a/b.ts')).toBe(defaultArea('src/a/b.ts'));
  });
});

describe('area map', () => {
  const config = {
    schemaVersion: 1 as const,
    areas: [
      { glob: 'convex/billing/**', area: 'convex/billing' },
      { glob: 'convex/**', area: 'convex' },
    ],
  };

  it('uses the first matching glob', () => {
    const areaOf = createAreaOf(config);
    expect(areaOf('convex/billing/a.ts')).toBe('convex/billing');
    expect(areaOf('convex/users/a.ts')).toBe('convex');
  });

  it('uses the default area when no glob matches', () => {
    expect(createAreaOf(config)('src/app/a.ts')).toBe('src/app');
    expect(createAreaOf(undefined)('convex/a/b.ts')).toBe('convex/a');
  });

  it('sorts the modules by path', () => {
    const map = buildAreaMap(['b.ts', 'a/x.ts'], undefined);
    expect(map.modules.map((m) => m.path)).toEqual(['a/x.ts', 'b.ts']);
  });

  it('gives the area group', () => {
    expect(areaGroup('convex/billing')).toBe('convex');
    expect(areaGroup('src')).toBe('src');
  });
});
