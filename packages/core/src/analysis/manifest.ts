/**
 * Reads the `package.json` files of a code base. The files are data of a code base that
 * Codemap does not control, so the reader checks each field and ignores what it does not know.
 */

import { posix } from 'node:path';
import type { PathAlias } from './ports';

export interface Workspace {
  name: string;
  dir: string;
  exports: Record<string, unknown>;
  main: string | undefined;
}

const asRecord = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

function parseJson(text: string): Record<string, unknown> {
  try {
    return asRecord(JSON.parse(text));
  } catch {
    return {};
  }
}

export function pickTarget(value: unknown): string | undefined {
  if (typeof value === 'string') return value;
  if (typeof value !== 'object' || value === null) return undefined;
  const record = asRecord(value);
  for (const condition of ['import', 'default']) {
    const target = pickTarget(record[condition]);
    if (target !== undefined) return target;
  }
  return undefined;
}

export function readImportAliases(files: ReadonlyMap<string, string>): PathAlias[] {
  const imports = asRecord(parseJson(files.get('package.json') ?? '{}').imports);
  return Object.entries(imports).flatMap(([pattern, value]) => {
    const target = pickTarget(value);
    return target === undefined ? [] : [{ pattern, targets: [posix.normalize(target)] }];
  });
}

function exportsOf(value: unknown): Record<string, unknown> {
  if (typeof value === 'string') return { '.': value };
  const record = asRecord(value);
  const isSubpathMap = Object.keys(record).some((key) => key.startsWith('.'));
  return isSubpathMap ? record : { '.': record };
}

export function readWorkspaces(files: ReadonlyMap<string, string>): Workspace[] {
  const result: Workspace[] = [];
  for (const [path, text] of files) {
    if (path === 'package.json' || !path.endsWith('/package.json')) continue;
    const manifest = parseJson(text);
    if (typeof manifest.name !== 'string') continue;
    const main = typeof manifest.main === 'string' ? manifest.main : undefined;
    result.push({
      name: manifest.name,
      dir: posix.dirname(path),
      exports: exportsOf(manifest.exports),
      main,
    });
  }
  return result;
}
