import { parseArgs } from 'node:util';
import { err, ok, type Result } from '@codeblocks/core/schema';

export interface CommonOptions {
  json: boolean;
  repo: string;
  includeTests: boolean;
}

export type Command =
  | ({ kind: 'snapshot'; ref: string } & CommonOptions)
  | ({ kind: 'diff'; base: string; head: string } & CommonOptions)
  | { kind: 'help' };

export interface UsageError {
  message: string;
}

export const USAGE = `Usage:
  codemap snapshot <ref> [--json] [--repo <path>] [--tests]
  codemap diff <base>..<head> [--json] [--repo <path>] [--tests]

Options:
  --json         Print the JSON document and nothing else.
  --repo <path>  The git repository to read. The default is the current folder.
  --tests        Read test files as modules.
  --help         Print this text.
`;

const OPTIONS = {
  json: { type: 'boolean' },
  repo: { type: 'string' },
  tests: { type: 'boolean' },
  help: { type: 'boolean' },
} as const;

function splitRange(range: string): { base: string; head: string } | undefined {
  const parts = range.split('..');
  const [base, head] = parts;
  return parts.length === 2 && base && head ? { base, head } : undefined;
}

function parseOptions(argv: readonly string[]) {
  try {
    return ok(parseArgs({ args: [...argv], options: OPTIONS, allowPositionals: true }));
  } catch (cause) {
    return err({ message: cause instanceof Error ? cause.message : String(cause) });
  }
}

function commandOf(
  name: string,
  target: string,
  common: CommonOptions,
): Result<Command, UsageError> {
  if (name === 'snapshot') return ok({ kind: 'snapshot', ref: target, ...common });
  if (name !== 'diff') return err({ message: `Unknown command "${name}".` });
  const range = splitRange(target);
  if (range === undefined) return err({ message: 'Write the range as <base>..<head>.' });
  return ok({ kind: 'diff', ...range, ...common });
}

export function parseCommand(argv: readonly string[]): Result<Command, UsageError> {
  const parsed = parseOptions(argv);
  if (!parsed.ok) return parsed;
  const { values, positionals } = parsed.value;
  const [name, target, ...rest] = positionals;
  if (values.help || name === undefined) return ok({ kind: 'help' });
  if (target === undefined || rest.length > 0) {
    return err({ message: `The command "${name}" needs exactly one argument.` });
  }
  const common = {
    json: values.json === true,
    repo: values.repo ?? '.',
    includeTests: values.tests === true,
  };
  return commandOf(name, target, common);
}
