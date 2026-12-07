import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { parseDiff, type Diff } from '@codeblocks/core/schema';
import { main } from './main';

/** Golden tests: the results of the prototype for CodeBlocks PR #15 and PR #16 (issue #17). */

const PR15 = {
  base: 'ad2ef7d7fe501fde265dba07ee37dee5f0f0287c',
  head: '398c2e1371772f3aaf8a5ea6d54621dbdf663cfb',
};
const PR16 = {
  base: '398c2e1371772f3aaf8a5ea6d54621dbdf663cfb',
  head: '5c2442c4eb0da5e46d2761ed2d4d512d7203be5e',
};

const root = execFileSync('git', ['rev-parse', '--show-toplevel'], {
  encoding: 'utf8',
}).trim();

function hasCommit(sha: string): boolean {
  try {
    execFileSync('git', ['-C', root, 'cat-file', '-e', `${sha}^{commit}`], {
      stdio: 'ignore',
    });
    return true;
  } catch {
    return false;
  }
}

async function diffOf(range: { base: string; head: string }): Promise<Diff> {
  for (const sha of [range.base, range.head]) {
    if (!hasCommit(sha)) {
      throw new Error(
        `The commit ${sha} is missing. Fetch the full history (fetch-depth: 0).`,
      );
    }
  }
  const out: string[] = [];
  const io = { stdout: (t: string) => out.push(t), stderr: (t: string) => out.push(t) };
  const code = await main(
    ['diff', `${range.base}..${range.head}`, '--json', '--repo', root],
    io,
  );
  expect(code).toBe(0);
  const parsed = parseDiff(out.join(''));
  if (!parsed.ok) throw new Error(parsed.error.message);
  return parsed.value;
}

describe('PR #16: a pure move into packages/core', () => {
  it('moves 56 files, renames 10 areas and changes no edge', async () => {
    const diff = await diffOf(PR16);
    expect(diff.modules.moved).toHaveLength(56);
    expect(diff.modules.added).toEqual([]);
    expect(diff.modules.removed).toEqual([]);
    expect(diff.moveGroups).toEqual([{ from: './', to: 'packages/core/', count: 56 }]);
    expect(diff.areaChanges).toHaveLength(10);
    expect(diff.areaChanges.every((c) => c.kind === 'rename')).toBe(true);
    expect(diff.areaEdges).toEqual({ added: [], removed: [], changed: [] });
    expect(diff.externals).toEqual([]);
  });
});

describe('PR #15: ports and adapters', () => {
  it('moves typescript and fflate out of the domain, and src/main becomes the root', async () => {
    const diff = await diffOf(PR15);
    const typescript = diff.externals.find((x) => x.name === 'typescript');
    expect(typescript?.left).toEqual(['src/execution/runtime', 'src/modeling']);
    expect(typescript?.entered).toEqual([
      'src/execution/adapters',
      'src/modeling/adapters',
    ]);
    const fflate = diff.modules.moved.find((m) =>
      m.to.endsWith('fflate-project-exporter.ts'),
    );
    expect(fflate?.from).toBe('src/compilation/vfs.ts');
    const added = diff.areaEdges.added.map((e) => `${e.from} -> ${e.to}`);
    expect(added).toContain('src -> src/compilation/adapters');
    expect(added).toContain('src -> src/editor/adapters');
    expect(added).toContain('src -> src/execution/adapters');
  });
});
