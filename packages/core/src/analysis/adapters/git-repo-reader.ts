/** It never touches the working tree. */

import { spawn } from 'node:child_process';
import { err, ok, type Result } from '../../schema';
import type { GitChanges, PathChange, PortError, RepoReader } from '../ports';

const MAX_OUTPUT_BYTES = 1 << 30;

function run(
  cwd: string,
  args: readonly string[],
  input?: string,
): Promise<Result<Buffer, PortError>> {
  return new Promise((resolve) => {
    const child = spawn('git', ['-C', cwd, ...args], { stdio: ['pipe', 'pipe', 'pipe'] });
    const out: Buffer[] = [];
    const errors: Buffer[] = [];
    let size = 0;
    child.stdout.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_OUTPUT_BYTES) child.kill();
      else out.push(chunk);
    });
    child.stderr.on('data', (chunk: Buffer) => errors.push(chunk));
    child.on('error', (cause) =>
      resolve(err({ message: `Cannot run git: ${cause.message}` })),
    );
    child.on('close', (code) => {
      if (code === 0) return resolve(ok(Buffer.concat(out)));
      const reason = Buffer.concat(errors).toString('utf8').trim().split('\n')[0];
      resolve(
        err({ message: `git ${args[0]} failed: ${reason || `exit code ${code}`}` }),
      );
    });
    child.stdin.on('error', () => undefined);
    child.stdin.end(input);
  });
}

/** Parses the output of `git cat-file --batch`. A line `<oid> blob <size>` comes before each blob. */
function parseBatch(output: Buffer, paths: readonly string[]): Map<string, string> {
  const files = new Map<string, string>();
  let position = 0;
  for (const path of paths) {
    const newline = output.indexOf(10, position);
    if (newline < 0) break;
    const [, type, size] = output.subarray(position, newline).toString('utf8').split(' ');
    const start = newline + 1;
    if (type !== 'blob') {
      position = start;
      continue;
    }
    const end = start + Number(size);
    files.set(path, output.subarray(start, end).toString('utf8'));
    position = end + 1;
  }
  return files;
}

/** Parses `git diff --name-status -z`. A rename or a copy has a status, a source and a target. */
function parseChanges(output: string): GitChanges {
  const parts = output.split('\0');
  const changes: GitChanges = { renames: [], copies: [] };
  for (let i = 0; i < parts.length - 1;) {
    const status = parts[i];
    const isMove = status.startsWith('R') || status.startsWith('C');
    if (isMove) {
      const change: PathChange = { from: parts[i + 1], to: parts[i + 2] };
      (status.startsWith('R') ? changes.renames : changes.copies).push(change);
    }
    i += isMove ? 3 : 2;
  }
  return changes;
}

export class GitRepoReader implements RepoReader {
  constructor(private readonly repoPath: string) {}

  async resolveCommit(ref: string): Promise<Result<string, PortError>> {
    const out = await run(this.repoPath, [
      'rev-parse',
      '--verify',
      '--end-of-options',
      `${ref}^{commit}`,
    ]);
    if (!out.ok) return err({ message: `Cannot find the ref "${ref}".` });
    return ok(out.value.toString('utf8').trim());
  }

  async listFiles(commit: string): Promise<Result<string[], PortError>> {
    const out = await run(this.repoPath, ['ls-tree', '-r', '--name-only', '-z', commit]);
    if (!out.ok) return out;
    return ok(out.value.toString('utf8').split('\0').filter(Boolean).sort());
  }

  async readFiles(
    commit: string,
    paths: readonly string[],
  ): Promise<Result<Map<string, string>, PortError>> {
    const readable = paths.filter((path) => !path.includes('\n'));
    if (readable.length === 0) return ok(new Map());
    const input = readable.map((path) => `${commit}:${path}`).join('\n') + '\n';
    const out = await run(this.repoPath, ['cat-file', '--batch'], input);
    if (!out.ok) return out;
    return ok(parseBatch(out.value, readable));
  }

  async changes(base: string, head: string): Promise<Result<GitChanges, PortError>> {
    const out = await run(this.repoPath, [
      'diff',
      '-M',
      '-C',
      '--name-status',
      '-z',
      base,
      head,
    ]);
    if (!out.ok) return out;
    return ok(parseChanges(out.value.toString('utf8')));
  }
}
