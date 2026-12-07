/**
 * A small glob matcher for the area config (ADR 0009, section 5).
 * `**` matches any number of segments, `*` matches inside one segment, and `?` matches one character.
 */

const SPECIAL = /[.+^${}()|[\]\\]/g;

function toPattern(glob: string): string {
  let out = '';
  for (let i = 0; i < glob.length; i++) {
    const char = glob[i];
    if (char === '*' && glob[i + 1] === '*') {
      const slash = glob[i + 2] === '/';
      out += slash ? '(?:.*/)?' : '.*';
      i += slash ? 2 : 1;
    } else if (char === '*') out += '[^/]*';
    else if (char === '?') out += '[^/]';
    else out += char.replace(SPECIAL, '\\$&');
  }
  return out;
}

/** The glob is relative to the root of the code base. */
export function compileGlob(glob: string): (path: string) => boolean {
  const pattern = new RegExp(`^${toPattern(glob)}$`);
  return (path) => pattern.test(path);
}
