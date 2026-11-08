/**
 * TypeScript lib file provider for the in-memory language service.
 *
 * Browser (Vite) path: `import.meta.glob` over the typescript package's
 * `lib.*.d.ts` files as raw strings. The glob call is statically expanded at
 * build time by Vite (vitest shares the same transform pipeline), so it is
 * only ever evaluated inside a Vite-processed bundle.
 *
 * Node fallback: when the glob is unavailable (plain Node) or comes back
 * empty, read `node_modules/typescript/lib/lib.*.d.ts` from disk through
 * `ts.sys` (typescript's own fs wrapper; `ts.sys` is undefined in browsers,
 * so this path can never run there).
 */

import ts from 'typescript';
import { adapterFail, ok, type Result, type TypeServiceError } from '../../modeling';

let cache: Record<string, string> | null = null;

/** Lib file contents keyed by basename, e.g. `lib.es2022.d.ts`. */
export function loadLibFiles(): Result<Record<string, string>, TypeServiceError> {
  if (!cache) cache = loadLibFilesFromVite() ?? loadLibFilesFromDisk();
  if (!cache || Object.keys(cache).length === 0) {
    return adapterFail(
      'libs-unavailable',
      'Unable to load the TypeScript lib.*.d.ts files (no Vite glob, no ts.sys).',
    );
  }
  return ok(cache);
}

function loadLibFilesFromVite(): Record<string, string> | null {
  try {
    const modules =
      // @ts-expect-error -- `import.meta.glob` is injected by Vite's static
      // transform (typed by vite/client when its types are referenced). In
      // plain Node the property is undefined, the call throws, and we fall
      // back to disk loading below.
      import.meta.glob('/node_modules/typescript/lib/lib.*.d.ts', {
        query: '?raw',
        import: 'default',
        eager: true,
      }) as Record<string, unknown>;
    const out: Record<string, string> = {};
    for (const [path, text] of Object.entries(modules)) {
      if (typeof text !== 'string') continue;
      out[path.slice(path.lastIndexOf('/') + 1)] = text;
    }
    return Object.keys(out).length > 0 ? out : null;
  } catch {
    return null;
  }
}

/** Node/vitest fallback — exported for direct testing. */
export function loadLibFilesFromDisk(): Record<string, string> | null {
  const sys = ts.sys as ts.System | undefined;
  if (!sys) return null;
  const exec = sys.getExecutingFilePath(); // …/node_modules/typescript/lib/typescript.js
  const libDir = exec.slice(0, exec.lastIndexOf('/'));
  const out: Record<string, string> = {};
  for (const file of sys.readDirectory(libDir, ['.d.ts'])) {
    const base = file.slice(file.lastIndexOf('/') + 1);
    if (!base.startsWith('lib.') || !base.endsWith('.d.ts')) continue;
    const text = sys.readFile(file);
    if (text !== undefined) out[base] = text;
  }
  return Object.keys(out).length > 0 ? out : null;
}
