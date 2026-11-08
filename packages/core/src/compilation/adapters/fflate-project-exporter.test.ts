import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import type { GeneratedFile } from '../../modeling';
import { projectExporterContract } from '../../testing/contracts/exporter.contract';
import { FflateProjectExporter } from './fflate-project-exporter';

const files: GeneratedFile[] = [
  { path: 'main.ts', content: "import { main } from './definitions/main';\nmain();\n" },
  { path: 'definitions/main.ts', content: 'export function main() {\n  return 42;\n}\n' },
  {
    path: 'definitions/double.ts',
    content: 'export function double(x: number) {\n  return x * 2;\n}\n',
  },
];

const projectJson = JSON.stringify({
  name: 'My Project!',
  entryDefId: 'def_main',
  definitions: {},
});

async function unzip(blob: Blob): Promise<Record<string, Uint8Array>> {
  return unzipSync(new Uint8Array(await blob.arrayBuffer()));
}

function exportProjectZip(input: GeneratedFile[], json: string): Blob {
  const result = new FflateProjectExporter().exportZip(input, json);
  if (!result.ok) throw new Error(result.error.message);
  return result.value;
}

projectExporterContract('FflateProjectExporter', () => new FflateProjectExporter());

describe('FflateProjectExporter', () => {
  it('packages generated files under src/ plus project + scaffolding', async () => {
    const blob = exportProjectZip(files, projectJson);
    expect(blob.type).toBe('application/zip');

    const entries = await unzip(blob);
    expect(Object.keys(entries).sort()).toEqual([
      'README.md',
      'package.json',
      'project.codeblocks.json',
      'src/definitions/double.ts',
      'src/definitions/main.ts',
      'src/main.ts',
      'tsconfig.json',
    ]);
  });

  it('round-trips file contents byte-exactly', async () => {
    const entries = await unzip(exportProjectZip(files, projectJson));
    for (const file of files) {
      expect(strFromU8(entries[`src/${file.path}`]!)).toBe(file.content);
    }
    expect(strFromU8(entries['project.codeblocks.json']!)).toBe(projectJson);
  });

  it('emits a runnable tsx package.json and a tsconfig', async () => {
    const entries = await unzip(exportProjectZip(files, projectJson));

    const pkg = JSON.parse(strFromU8(entries['package.json']!)) as {
      name: string;
      scripts: Record<string, string>;
      devDependencies: Record<string, string>;
    };
    expect(pkg.name).toBe('my-project');
    expect(pkg.scripts.start).toBe('tsx src/main.ts');
    expect(pkg.devDependencies.tsx).toBeDefined();
    expect(pkg.devDependencies.typescript).toBeDefined();

    const tsconfig = JSON.parse(strFromU8(entries['tsconfig.json']!)) as {
      compilerOptions: { strict: boolean };
      include: string[];
    };
    expect(tsconfig.compilerOptions.strict).toBe(true);
    expect(tsconfig.include).toEqual(['src']);

    expect(strFromU8(entries['README.md']!)).toContain('tsx src/main.ts');
  });

  it('falls back to a default package name for unparsable project JSON', async () => {
    const entries = await unzip(exportProjectZip(files, 'not json'));
    const pkg = JSON.parse(strFromU8(entries['package.json']!)) as { name: string };
    expect(pkg.name).toBe('codeblocks-project');
    expect(strFromU8(entries['project.codeblocks.json']!)).toBe('not json');
  });
});

describe('FflateProjectExporter errors', () => {
  it('returns zip-failed when the file list is broken', () => {
    const result = new FflateProjectExporter().exportZip(
      null as unknown as GeneratedFile[],
      projectJson,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.kind).toBe('zip-failed');
  });
});
