/** A module is a source file that is not a test, a generated file or a build output. */

const SOURCE = /\.(ts|tsx|mts|cts|js|mjs|jsx|svelte)$/;
const EXCLUDED =
  /(^|\/)(node_modules|dist|build|coverage|\.claude|\.git|_generated|paraglide|public|docs|\.svelte-kit|\.output|\.vinxi)\/|\.d\.ts$|\.gen\.[jt]s$|\.config\.[cm]?[jt]s$/;
const TEST =
  /\.(test|spec|property|model)\.[cm]?[jt]sx?$|(^|\/)(tests?|e2e|__tests__|testing)\//;
const MANIFEST = /(^|\/)package\.json$/;

export const TSCONFIG_PATH = 'tsconfig.json';
export const AREA_CONFIG_PATH = 'codemap.config.json';

export interface FileOptions {
  includeTests?: boolean;
}

export function isModulePath(path: string, options: FileOptions = {}): boolean {
  if (!SOURCE.test(path) || EXCLUDED.test(path)) return false;
  return options.includeTests === true || !TEST.test(path);
}

const isManifest = (path: string): boolean =>
  MANIFEST.test(path) && !/(^|\/)node_modules\//.test(path);

export function selectPaths(
  paths: readonly string[],
  options: FileOptions = {},
): string[] {
  return paths.filter(
    (path) =>
      isModulePath(path, options) ||
      isManifest(path) ||
      path === TSCONFIG_PATH ||
      path === AREA_CONFIG_PATH,
  );
}
