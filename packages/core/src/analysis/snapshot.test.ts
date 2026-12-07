import { describe, expect, it } from 'vitest';
import { buildSnapshot, type Extractor } from '.';
import { TsModuleScanner, type TsProgram } from './adapters';
import { moduleId, parseSnapshot, type Snapshot } from '../schema';

const scanner = new TsModuleScanner();

function build(
  files: Record<string, string>,
  extractors: Extractor<TsProgram>[] = [],
): Snapshot {
  const result = buildSnapshot({
    ref: 'r',
    commit: 'c',
    files: new Map(Object.entries(files)),
    scanner,
    extractors,
  });
  if (!result.ok) throw new Error(result.error.message);
  return result.value;
}

const edgesOf = (s: Snapshot) =>
  s.edges.map(
    (e) =>
      `${e.from.replace('module:', '')} -${e.kind}${e.via ? `/${e.via}` : ''}-> ${e.to.replace(/^(module|external):/, '')}`,
  );

describe('buildSnapshot', () => {
  it('finds static, dynamic and URL imports and external packages', () => {
    const s = build({
      'src/a.ts': `import { b } from './b';
import fs from 'node:fs';
export const x = import('./c');
export const w = new URL('./worker.ts', import.meta.url);`,
      'src/b.ts': 'export const b = 1;',
      'src/c.ts': 'export const c = 1;',
      'src/worker.ts': "import 'fflate';",
    });
    expect(edgesOf(s)).toEqual([
      'src/a.ts -import/static-> node:fs',
      'src/a.ts -import/static-> src/b.ts',
      'src/a.ts -import/dynamic-> src/c.ts',
      'src/a.ts -import/url-> src/worker.ts',
      'src/worker.ts -import/static-> fflate',
    ]);
    expect(s.nodes.filter((n) => n.kind === 'external').map((n) => n.id)).toEqual([
      'external:fflate',
      'external:node:fs',
    ]);
  });

  it('resolves tsconfig paths and workspace exports', () => {
    const s = build({
      'tsconfig.json':
        '{ // comment\n "compilerOptions": { "baseUrl": ".", "paths": { "@/*": ["src/*"] } } }',
      'package.json': '{}',
      'packages/core/package.json': '{"name":"@x/core","exports":{"./m":"./src/m.ts"}}',
      'packages/core/src/m.ts': 'export const m = 1;',
      'src/a.ts': "import '@/b'; import '@x/core/m';",
      'src/b.ts': 'export const b = 1;',
    });
    expect(edgesOf(s)).toEqual([
      'src/a.ts -import/static-> packages/core/src/m.ts',
      'src/a.ts -import/static-> src/b.ts',
    ]);
  });

  it('counts exports and lines, and reads a Svelte script', () => {
    const s = build({
      'src/a.ts':
        'export const a = 1, b = 2;\n\nexport function f() {}\nexport { a as z };\n',
      'src/c.svelte': '<script lang="ts">import "./a";</script>\n<p>hi</p>',
    });
    const a = s.nodes.find((n) => n.id === 'module:src/a.ts');
    expect(a).toMatchObject({ exports: 4, loc: 3 });
    expect(edgesOf(s)).toEqual(['src/c.svelte -import/static-> src/a.ts']);
  });

  it('records the re-exports of a module that has only imports and re-exports', () => {
    const s = build({
      'old/a.ts': "export * from '../new/a';",
      'new/a.ts': 'export const a = 1;',
      'old/b.ts': "export * from '../new/a'; export const own = 1;",
    });
    const reexports = (path: string) => {
      const node = s.nodes.find((n) => n.id === moduleId(path));
      return node?.kind === 'module' ? node.reexports : undefined;
    };
    expect(reexports('old/a.ts')).toEqual(['module:new/a.ts']);
    expect(reexports('old/b.ts')).toEqual([]);
  });

  it('skips tests, generated files and type declarations', () => {
    const s = build({
      'src/a.ts': "import './a.test';",
      'src/a.test.ts': 'export {}',
      'convex/_generated/api.ts': 'export {}',
      'src/x.d.ts': 'export {}',
    });
    expect(s.nodes.map((n) => n.id)).toEqual([
      'external:./a.test'.replace('external:./a.test', 'module:src/a.ts'),
    ]);
  });

  it('is deterministic and valid JSON of the schema', () => {
    const files = { 'b.ts': "import './a';", 'a.ts': 'export {}' };
    const first = JSON.stringify(build(files));
    expect(JSON.stringify(build({ 'a.ts': files['a.ts'], 'b.ts': files['b.ts'] }))).toBe(
      first,
    );
    expect(parseSnapshot(first).ok).toBe(true);
    expect(first).not.toContain(process.cwd());
  });

  it('merges the output of an extractor and keeps an existing node', () => {
    const extractor: Extractor<TsProgram> = {
      name: 'test',
      extract: () => ({
        nodes: [
          { id: 'table:posts', kind: 'table', name: 'posts' },
          { id: 'module:a.ts', kind: 'table', name: 'dup' },
        ],
        edges: [{ from: 'module:a.ts', to: 'table:posts', kind: 'write' }],
      }),
    };
    const s = build({ 'a.ts': 'export {}' }, [extractor]);
    expect(s.nodes.map((n) => n.id)).toEqual(['module:a.ts', 'table:posts']);
    expect(s.nodes[0].kind).toBe('module');
    expect(s.edges).toEqual([{ from: 'module:a.ts', to: 'table:posts', kind: 'write' }]);
  });

  it('gives the extractor a type checker', () => {
    let types = 0;
    build({ 'a.ts': 'export const a: number = 1;' }, [
      {
        name: 'checker',
        extract: ({ program }) => {
          types = program
            .getSourceFiles()
            .filter((f) => f.fileName.endsWith('a.ts')).length;
          program.getTypeChecker();
          return { nodes: [], edges: [] };
        },
      },
    ]);
    expect(types).toBe(1);
  });
});
