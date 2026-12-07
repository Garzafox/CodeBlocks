import { afterEach, describe, expect, it } from 'vitest';
import { GitFixture } from '../testing/git-fixture';
import { GitRepoReader, TsModuleScanner } from '../analysis/adapters';
import { readAreaConfig, takeSnapshot } from '../analysis';
import { diffSnapshots } from '.';

let fixture: GitFixture | undefined;
afterEach(() => fixture?.dispose());

const body = (name: string) =>
  `export function ${name}(value: number): number {\n  return value + 1;\n}\nexport const label = '${name}';\n`;

async function diffRefs(git: GitFixture, base: string, head: string) {
  const repo = new GitRepoReader(git.dir);
  const deps = { repo, scanner: new TsModuleScanner(), extractors: [] };
  const [a, b] = await Promise.all([takeSnapshot(deps, base), takeSnapshot(deps, head)]);
  const changes = await repo.changes(base, head);
  const config = await readAreaConfig(repo, head);
  if (!a.ok || !b.ok || !changes.ok || !config.ok) throw new Error('read failed');
  return diffSnapshots({
    base: a.value,
    head: b.value,
    changes: changes.value,
    areaConfig: config.value,
  });
}

describe('a move plus shims in a synthetic git repo', () => {
  it('reports the move, with no module added and no changed area edge', async () => {
    fixture = new GitFixture();
    fixture.writeAll({
      'src/a.ts': `import { util } from './util';\n${body('a')}export const x = util(1);\n`,
      'src/util.ts': body('util'),
      'src/main.ts': "import { a } from './a';\nexport const m = a(1);\n",
    });
    const base = fixture.commit('base');
    fixture.writeAll({
      'lib/a.ts': `import { util } from './util';\n${body('a')}export const x = util(1);\n`,
      'lib/util.ts': body('util'),
      'src/a.ts': "export * from '../lib/a';\n",
      'src/util.ts': "export * from '../lib/util';\n",
    });
    const head = fixture.commit('move with shims');

    const diff = await diffRefs(fixture, base, head);
    expect(diff.modules.moved).toEqual([
      { from: 'src/a.ts', to: 'lib/a.ts', shim: true },
      { from: 'src/util.ts', to: 'lib/util.ts', shim: true },
    ]);
    expect(diff.modules.added).toEqual([]);
    expect(diff.modules.removed).toEqual([]);
    expect(diff.areaEdges).toEqual({ added: [], removed: [], changed: [] });
    expect(diff.areaChanges).toEqual([]);
  });

  it('reports a git rename without a shim', async () => {
    fixture = new GitFixture();
    fixture.write('src/a.ts', body('a'));
    const base = fixture.commit('base');
    fixture.move('src/a.ts', 'lib/a.ts');
    const head = fixture.commit('rename');
    const diff = await diffRefs(fixture, base, head);
    expect(diff.modules.moved).toEqual([
      { from: 'src/a.ts', to: 'lib/a.ts', shim: false },
    ]);
    expect(diff.areaChanges).toEqual([
      { kind: 'rename', from: 'src', to: 'lib', modules: 1 },
    ]);
  });

  it('uses the area config of the head for both sides', async () => {
    fixture = new GitFixture();
    fixture.write('src/a.ts', body('a'));
    const base = fixture.commit('base');
    fixture.move('src/a.ts', 'lib/a.ts');
    fixture.write(
      'codemap.config.json',
      JSON.stringify({
        schemaVersion: 1,
        areas: [
          { glob: 'src/**', area: 'x' },
          { glob: 'lib/**', area: 'x' },
        ],
      }),
    );
    const head = fixture.commit('rename and config');
    const diff = await diffRefs(fixture, base, head);
    expect(diff.modules.moved).toHaveLength(1);
    expect(diff.areaMoves).toEqual([]);
  });
});
