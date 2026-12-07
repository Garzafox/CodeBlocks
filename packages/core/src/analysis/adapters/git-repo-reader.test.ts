import { afterEach, describe, expect, it } from 'vitest';
import { GitFixture } from '../../testing/git-fixture';
import { readAreaConfig, takeSnapshot } from '..';
import { GitRepoReader, TsModuleScanner } from '.';

let fixture: GitFixture | undefined;
afterEach(() => fixture?.dispose());

function repo(): GitFixture {
  fixture = new GitFixture();
  return fixture;
}

describe('GitRepoReader', () => {
  it('reads paths and text at a ref, with no checkout', async () => {
    const git = repo();
    git.writeAll({
      'src/a.ts': 'export const a = 1;\n',
      'src/é ü.ts': 'x',
      'README.md': 'r',
    });
    const first = git.commit('one');
    git.write('src/a.ts', 'changed');
    git.commit('two');

    const reader = new GitRepoReader(git.dir);
    const commit = await reader.resolveCommit(first);
    expect(commit).toEqual({ ok: true, value: first });
    const files = await reader.listFiles(first);
    expect(files).toEqual({ ok: true, value: ['README.md', 'src/a.ts', 'src/é ü.ts'] });
    const text = await reader.readFiles(first, ['src/a.ts', 'src/é ü.ts']);
    expect(text.ok && [...text.value]).toEqual([
      ['src/a.ts', 'export const a = 1;\n'],
      ['src/é ü.ts', 'x'],
    ]);
  });

  it('returns an error for a ref that does not exist', async () => {
    const git = repo();
    git.write('a.ts', '').commit('one');
    const result = await new GitRepoReader(git.dir).resolveCommit('nope');
    expect(result).toEqual({
      ok: false,
      error: { message: 'Cannot find the ref "nope".' },
    });
  });

  it('returns an error for a folder that is not a repository', async () => {
    const git = repo();
    const result = await new GitRepoReader(`${git.dir}/missing`).listFiles('HEAD');
    expect(result.ok).toBe(false);
  });
});

describe('takeSnapshot', () => {
  const deps = (dir: string) => ({
    repo: new GitRepoReader(dir),
    scanner: new TsModuleScanner(),
    extractors: [],
  });

  it('takes the snapshot of a ref and not of the working tree', async () => {
    const git = repo();
    git.writeAll({ 'src/a.ts': "import './b';", 'src/b.ts': 'export {}' });
    const sha = git.commit('one');
    git.write('src/c.ts', 'export {}');
    const result = await takeSnapshot(deps(git.dir), 'HEAD');
    expect(result.ok && result.value.commit).toBe(sha);
    expect(result.ok && result.value.ref).toBe('HEAD');
    expect(result.ok && result.value.nodes.map((n) => n.id)).toEqual([
      'module:src/a.ts',
      'module:src/b.ts',
    ]);
    expect(result.ok && result.value.edges).toHaveLength(1);
  });

  it('reads the area config at a ref, and reports an invalid file', async () => {
    const git = repo();
    git.write('a.ts', '').commit('none');
    expect(await readAreaConfig(new GitRepoReader(git.dir), 'HEAD')).toEqual({
      ok: true,
      value: undefined,
    });
    git.write(
      'codemap.config.json',
      '{"schemaVersion":1,"areas":[{"glob":"a/**","area":"x"}]}',
    );
    git.commit('valid');
    const valid = await readAreaConfig(new GitRepoReader(git.dir), 'HEAD');
    expect(valid.ok && valid.value?.areas).toHaveLength(1);
    git.write('codemap.config.json', '{"schemaVersion":1,"areas":[],"extra":1}');
    git.commit('invalid');
    const invalid = await readAreaConfig(new GitRepoReader(git.dir), 'HEAD');
    expect(invalid.ok).toBe(false);
  });
});
