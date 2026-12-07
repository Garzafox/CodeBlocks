/**
 * It reads no file system: it uses the set of known module paths.
 * Order: relative path, alias (tsconfig `paths` and `package.json` `imports`),
 * workspace package (`exports`), external package.
 */

import { posix } from 'node:path';
import { pickTarget, type Workspace } from './manifest';
import type { PathAlias } from './ports';

export type Resolution =
  | { kind: 'module'; path: string }
  | { kind: 'external'; name: string }
  | { kind: 'unresolved' };

export interface ResolverConfig {
  aliases: readonly PathAlias[];
  workspaces: readonly Workspace[];
}

const SUFFIXES = [
  '',
  '.ts',
  '.tsx',
  '.mts',
  '.js',
  '.mjs',
  '.jsx',
  '.svelte',
  '/index.ts',
  '/index.tsx',
  '/index.js',
];
const TS_FOR_JS = ['.ts', '.tsx', '.mts'];
const UNRESOLVED: Resolution = { kind: 'unresolved' };

function externalName(specifier: string): string {
  if (specifier.startsWith('node:')) return specifier;
  const segments = specifier.split('/');
  return specifier.startsWith('@') ? segments.slice(0, 2).join('/') : segments[0];
}

export function createResolver(
  modulePaths: ReadonlySet<string>,
  config: ResolverConfig,
): (from: string, specifier: string) => Resolution {
  const findFile = (raw: string): string | undefined => {
    const path = posix.normalize(raw);
    for (const suffix of SUFFIXES)
      if (modulePaths.has(path + suffix)) return path + suffix;
    // TypeScript allows `./a.js` for the file `./a.ts`.
    const stem = /^(.*)\.m?js$/.exec(path)?.[1];
    if (stem === undefined) return undefined;
    return TS_FOR_JS.map((ext) => stem + ext).find((candidate) =>
      modulePaths.has(candidate),
    );
  };
  const asModule = (path: string | undefined): Resolution =>
    path === undefined ? UNRESOLVED : { kind: 'module', path };

  const viaAlias = (specifier: string): Resolution | undefined => {
    for (const { pattern, targets } of config.aliases) {
      const star = pattern.indexOf('*');
      const hit =
        star >= 0 ? specifier.startsWith(pattern.slice(0, star)) : specifier === pattern;
      if (!hit) continue;
      const rest = star >= 0 ? specifier.slice(star) : '';
      const path = targets
        .map((target) => findFile(target.replace('*', rest)))
        .find(Boolean);
      return asModule(path);
    }
    return undefined;
  };

  const viaWorkspace = (specifier: string): Resolution | undefined => {
    const owner = config.workspaces.find(
      ({ name }) => specifier === name || specifier.startsWith(`${name}/`),
    );
    if (owner === undefined) return undefined;
    const subpath = `.${specifier.slice(owner.name.length)}`;
    const target =
      pickTarget(owner.exports[subpath]) ?? (subpath === '.' ? owner.main : undefined);
    return asModule(
      target === undefined ? undefined : findFile(posix.join(owner.dir, target)),
    );
  };

  return (from, rawSpecifier) => {
    const specifier = rawSpecifier.replace(/\?.*$/, '');
    if (specifier.startsWith('.'))
      return asModule(findFile(posix.join(posix.dirname(from), specifier)));
    return (
      viaAlias(specifier) ??
      viaWorkspace(specifier) ?? { kind: 'external', name: externalName(specifier) }
    );
  };
}
