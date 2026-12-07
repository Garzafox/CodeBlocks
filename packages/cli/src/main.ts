/**
 * The composition root of Codemap (ADR 0005, ADR 0009). It returns an exit code
 * and does not call `process.exit`.
 */

import { resolve } from 'node:path';
import { GitRepoReader, TsModuleScanner } from '@codeblocks/core/analysis/adapters';
import type { AnalysisDeps } from '@codeblocks/core/analysis';
import { parseCommand, USAGE, type Command } from './args';
import { diffCommand, snapshotCommand } from './commands';
import { formatDiff, formatSnapshot } from './format';
import type { TsProgram } from '@codeblocks/core/analysis/adapters';

export interface Io {
  stdout(text: string): void;
  stderr(text: string): void;
}

const processIo: Io = {
  stdout: (text) => void process.stdout.write(text),
  stderr: (text) => void process.stderr.write(text),
};

const json = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`;

async function execute(
  command: Exclude<Command, { kind: 'help' }>,
  io: Io,
): Promise<number> {
  const deps: AnalysisDeps<TsProgram> = {
    repo: new GitRepoReader(resolve(command.repo)),
    scanner: new TsModuleScanner(),
    extractors: [],
  };
  const options = { includeTests: command.includeTests };
  if (command.kind === 'snapshot') {
    const result = await snapshotCommand(deps, command.ref, options);
    if (!result.ok) return fail(io, result.error.message);
    io.stdout(command.json ? json(result.value.snapshot) : formatSnapshot(result.value));
    return 0;
  }
  const result = await diffCommand(deps, command.base, command.head, options);
  if (!result.ok) return fail(io, result.error.message);
  io.stdout(command.json ? json(result.value) : formatDiff(result.value));
  return 0;
}

function fail(io: Io, message: string): number {
  io.stderr(`codemap: ${message}\n`);
  return 1;
}

/** Runs one command. The exit code is 0 for success, 1 for a failure and 2 for a usage error. */
export async function main(argv: readonly string[], io: Io = processIo): Promise<number> {
  const parsed = parseCommand(argv);
  if (!parsed.ok) {
    io.stderr(`codemap: ${parsed.error.message}\n\n${USAGE}`);
    return 2;
  }
  if (parsed.value.kind === 'help') {
    io.stdout(USAGE);
    return 0;
  }
  return execute(parsed.value, io);
}
