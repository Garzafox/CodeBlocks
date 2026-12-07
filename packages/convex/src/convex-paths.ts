/**
 * Where the Convex functions of a code base live. A Convex folder is a folder named `convex`.
 * The `_generated` folder is not part of the source modules, so it never shows here.
 */

const CONVEX_MODULE = /^(?:(.*\/)?convex\/)(.+)\.(?:ts|tsx|js|jsx|mts|mjs)$/;

export interface ConvexModule {
  /** The path up to and including `convex/`, or an empty text. */
  root: string;
  /** The path under the Convex folder, without extension. For example `billing/invoices`. */
  name: string;
}

export function convexModuleOf(path: string): ConvexModule | undefined {
  const match = CONVEX_MODULE.exec(path);
  if (!match) return undefined;
  return { root: `${match[1] ?? ''}convex/`, name: match[2] };
}

export const isApiModule = (specifier: string): boolean =>
  /(^|\/)_generated\/api(\.js)?$/.test(specifier);

export const API_NAMES: ReadonlySet<string> = new Set(['api', 'internal']);

const commonDirectoryLength = (a: string, b: string): number => {
  const left = a.split('/');
  const right = b.split('/');
  let count = 0;
  while (count < left.length - 1 && left[count] === right[count]) count++;
  return count;
};

export function nearestRoot(
  roots: readonly string[],
  fromPath: string,
): string | undefined {
  let best: string | undefined;
  let bestLength = -1;
  for (const root of roots) {
    const length = commonDirectoryLength(root, fromPath);
    if (length > bestLength) {
      best = root;
      bestLength = length;
    }
  }
  return best;
}
