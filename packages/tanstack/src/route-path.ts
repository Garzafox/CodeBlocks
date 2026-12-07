/**
 * The URL path of a file route, from the path of its file under a `routes` folder.
 * It follows the file conventions of TanStack Router: a dot or a folder makes a segment,
 * `index` is the folder itself, and a segment with a leading `_` or in `(...)` has no URL part.
 */

const EXTENSION = /\.(?:lazy\.)?(?:tsx?|jsx?|mts|mjs)$/;

export function routePathOf(filePath: string): string | undefined {
  const marker = filePath.lastIndexOf('routes/');
  if (marker < 0) return undefined;
  const name = filePath.slice(marker + 'routes/'.length).replace(EXTENSION, '');
  const segments = name
    .split(/[./]/)
    .filter((part) => part !== '' && part !== 'index' && !part.startsWith('_'))
    .filter((part) => !/^\(.*\)$/.test(part) && !part.startsWith('-'));
  return `/${segments.join('/')}`;
}
