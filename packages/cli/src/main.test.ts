import { execFileSync } from 'node:child_process';
import { afterEach, describe, expect, it } from 'vitest';
import { parseDiff, parseSnapshot } from '@codeblocks/core/schema';
import { GitFixture } from '@codeblocks/core/testing/git-fixture';
import { main, type Io } from './main';

let fixture: GitFixture | undefined;
afterEach(() => fixture?.dispose());

function capture() {
  const out: string[] = [];
  const errors: string[] = [];
  const io: Io = { stdout: (t) => out.push(t), stderr: (t) => errors.push(t) };
  return { io, out: () => out.join(''), errors: () => errors.join('') };
}

function repoWithMove(): { base: string; head: string; dir: string } {
  fixture = new GitFixture();
  fixture.writeAll({
    'src/a.ts': "import { b } from './b';\nexport const a = b + 1;\n",
    'src/b.ts': 'export const b = 1;\nexport const c = 2;\n',
  });
  const base = fixture.commit('base');
  fixture.move('src/b.ts', 'lib/b.ts');
  fixture.write('src/a.ts', "import { b } from '../lib/b';\nexport const a = b + 1;\n");
  const head = fixture.commit('move');
  return { base, head, dir: fixture.dir };
}

describe('main', () => {
  it('prints the snapshot as JSON that the schema accepts', async () => {
    const { head, dir } = repoWithMove();
    const run = capture();
    const code = await main(['snapshot', head, '--json', '--repo', dir], run.io);
    expect(code).toBe(0);
    const parsed = parseSnapshot(run.out());
    expect(parsed.ok && parsed.value.nodes.map((n) => n.id)).toEqual([
      'module:lib/b.ts',
      'module:src/a.ts',
    ]);
  });

  it('prints the snapshot as text', async () => {
    const { head, dir } = repoWithMove();
    const run = capture();
    expect(await main(['snapshot', head, '--repo', dir], run.io)).toBe(0);
    expect(run.out()).toContain('modules 2, external packages 0, areas 2');
  });

  it('prints the diff of a move as JSON, with no changed area edge', async () => {
    const { base, head, dir } = repoWithMove();
    const run = capture();
    expect(
      await main(['diff', `${base}..${head}`, '--json', '--repo', dir], run.io),
    ).toBe(0);
    const parsed = parseDiff(run.out());
    expect(parsed.ok && parsed.value.modules.moved).toEqual([
      { from: 'src/b.ts', to: 'lib/b.ts', shim: false },
    ]);
    expect(parsed.ok && parsed.value.areaEdges.changed).toEqual([]);
  });

  it('prints the diff as text', async () => {
    const { base, head, dir } = repoWithMove();
    const run = capture();
    expect(await main(['diff', `${base}..${head}`, '--repo', dir], run.io)).toBe(0);
    expect(run.out()).toContain('moved 1 (shims 0)');
  });

  it('exits with 1 and a message for a ref that does not exist', async () => {
    const { dir } = repoWithMove();
    const run = capture();
    expect(await main(['snapshot', 'nope', '--repo', dir], run.io)).toBe(1);
    expect(run.errors()).toContain('Cannot find the ref "nope"');
    expect(run.out()).toBe('');
  });

  it('exits with 2 and the usage for a wrong command', async () => {
    const run = capture();
    expect(await main(['diff', 'main'], run.io)).toBe(2);
    expect(run.errors()).toContain('Usage:');
  });

  it('prints the usage for --help', async () => {
    const run = capture();
    expect(await main(['--help'], run.io)).toBe(0);
    expect(run.out()).toContain('codemap snapshot <ref>');
  });

  it('runs as the codemap command', () => {
    const { head, dir } = repoWithMove();
    const bin = new URL('../bin/codemap.mjs', import.meta.url).pathname;
    const text = execFileSync('node', [bin, 'snapshot', head, '--repo', dir], {
      encoding: 'utf8',
    });
    expect(text).toContain('modules 2');
  });
});
