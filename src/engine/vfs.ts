/**
 * VFS + export — packages the generated display files into a runnable zip
 * (`fflate` zipSync) and triggers browser downloads via an object URL.
 *
 * The exported zip layout:
 *   src/<generated files>          e.g. src/main.ts, src/definitions/double.ts
 *   project.codeblocks.json       the serialized project (source of truth)
 *   README.md
 *   package.json                  `npm start` → `tsx src/main.ts`
 *   tsconfig.json
 */

import { strToU8, zipSync } from 'fflate';
import type { GeneratedFile } from '../core/contracts';

function projectName(projectJson: string): string {
  try {
    const parsed = JSON.parse(projectJson) as { name?: unknown };
    if (typeof parsed.name === 'string' && parsed.name.trim().length > 0) {
      return parsed.name.trim();
    }
  } catch {
    // Fall through to the default name.
  }
  return 'codeblocks-project';
}

function slugify(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug.length > 0 ? slug : 'codeblocks-project';
}

function packageJson(slug: string): string {
  return `${JSON.stringify(
    {
      name: slug,
      private: true,
      version: '0.1.0',
      type: 'module',
      scripts: {
        start: 'tsx src/main.ts',
      },
      devDependencies: {
        tsx: '^4.19.0',
        typescript: '^5.7.3',
      },
    },
    null,
    2,
  )}\n`;
}

function tsconfigJson(): string {
  return `${JSON.stringify(
    {
      compilerOptions: {
        target: 'ES2022',
        module: 'ESNext',
        moduleResolution: 'Bundler',
        lib: ['ES2022'],
        strict: true,
        noEmit: true,
        skipLibCheck: true,
      },
      include: ['src'],
    },
    null,
    2,
  )}\n`;
}

function readme(name: string): string {
  return [
    `# ${name}`,
    '',
    'Exported from CodeBlocks — a visual dataflow programming tool. The graph',
    '(`project.codeblocks.json`) is the source of truth; the TypeScript files',
    'under `src/` are generated, read-only artifacts.',
    '',
    '## Run',
    '',
    '```sh',
    'npm install',
    'npm start   # runs: tsx src/main.ts',
    '```',
    '',
    '## Layout',
    '',
    '- `src/main.ts` — entry point.',
    '- `src/definitions/` — one generated file per definition.',
    '- `project.codeblocks.json` — the project graph; re-import it into',
    '  CodeBlocks to keep editing visually.',
    '',
  ].join('\n');
}

/** Zip the generated files + project JSON into a runnable `tsx` package. */
export function exportProjectZip(files: GeneratedFile[], projectJson: string): Blob {
  const name = projectName(projectJson);
  const entries: Record<string, Uint8Array> = {};
  for (const file of files) {
    entries[`src/${file.path}`] = strToU8(file.content);
  }
  entries['project.codeblocks.json'] = strToU8(projectJson);
  entries['README.md'] = strToU8(readme(name));
  entries['package.json'] = strToU8(packageJson(slugify(name)));
  entries['tsconfig.json'] = strToU8(tsconfigJson());
  const zipped = zipSync(entries);
  return new Blob([zipped], { type: 'application/zip' });
}

/** Trigger a browser download for `blob` via a temporary object URL. */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
