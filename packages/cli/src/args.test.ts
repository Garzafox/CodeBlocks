import { describe, expect, it } from 'vitest';
import { parseCommand } from './args';

const ok = (...argv: string[]) => {
  const result = parseCommand(argv);
  if (!result.ok) throw new Error(result.error.message);
  return result.value;
};

describe('parseCommand', () => {
  it('reads a snapshot command', () => {
    expect(ok('snapshot', 'main', '--json')).toEqual({
      kind: 'snapshot',
      ref: 'main',
      json: true,
      repo: '.',
      includeTests: false,
    });
  });

  it('reads a diff range and the options', () => {
    expect(ok('diff', 'v1..HEAD', '--repo', '/x', '--tests')).toEqual({
      kind: 'diff',
      base: 'v1',
      head: 'HEAD',
      json: false,
      repo: '/x',
      includeTests: true,
    });
  });

  it('gives help for no command and for --help', () => {
    expect(ok()).toEqual({ kind: 'help' });
    expect(ok('diff', '--help')).toEqual({ kind: 'help' });
  });

  it.each([
    [['diff', 'main']],
    [['diff', 'a..b..c']],
    [['diff', '..b']],
    [['snapshot']],
    [['snapshot', 'a', 'b']],
    [['serve', 'x']],
    [['snapshot', 'a', '--nope']],
  ])('rejects %j', (argv) => {
    expect(parseCommand(argv).ok).toBe(false);
  });
});
