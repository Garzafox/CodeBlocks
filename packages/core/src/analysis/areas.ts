/**
 * The area config, the default area and the area map (ADR 0009, sections 5 and 6).
 * The default area comes from the path only, so a path gets the same area at each ref.
 */

import type { AreaConfig, AreaMap } from '../schema';
import { SCHEMA_VERSION } from '../schema';
import { compileGlob } from './glob';
import { compare } from './sort';

export const DEFAULT_AREA_DEPTH = 3;
export const ROOT_AREA = '(root)';

/**
 * `packages/<name>/src/<a>/<b>/file.ts` has the area `<name>/<a>/<b>`.
 * Other paths use the first folders. A file at the root has the area `(root)`.
 */
export function defaultArea(path: string): string {
  const folders = path.split('/').slice(0, -1);
  const isPackage =
    folders[0] === 'packages' && folders.length >= 3 && folders[2] === 'src';
  const trimmed = isPackage ? [folders[1], ...folders.slice(3)] : folders;
  if (trimmed.length === 0) return ROOT_AREA;
  return trimmed.slice(0, DEFAULT_AREA_DEPTH).join('/');
}

/** The first matching glob wins. Without a match, the default area. */
export type AreaOf = (path: string) => string;

export function createAreaOf(config: AreaConfig | undefined): AreaOf {
  const rules = (config?.areas ?? []).map((entry) => ({
    matches: compileGlob(entry.glob),
    area: entry.area,
  }));
  return (path) => rules.find((rule) => rule.matches(path))?.area ?? defaultArea(path);
}

export const areaGroup = (area: string): string => area.split('/')[0];

export function buildAreaMap(
  paths: readonly string[],
  config: AreaConfig | undefined,
): AreaMap {
  const areaOf = createAreaOf(config);
  const modules = [...paths].sort(compare).map((path) => ({ path, area: areaOf(path) }));
  return { schemaVersion: SCHEMA_VERSION, kind: 'area-map', modules };
}
