/**
 * The service ports of Analysis (ADR 0005). A port uses domain terms only.
 * The adapters in `adapters/` implement them with git and the TypeScript compiler.
 */

import type { Result } from '../schema';

/** A port failed. The message says why, in one sentence. */
export interface PortError {
  message: string;
}

export interface PathChange {
  from: string;
  to: string;
}

export interface GitChanges {
  renames: PathChange[];
  copies: PathChange[];
}

/** Reads a code base at a git ref, without a checkout. */
export interface RepoReader {
  resolveCommit(ref: string): Promise<Result<string, PortError>>;
  /** The paths of all files at `commit`, sorted. */
  listFiles(commit: string): Promise<Result<string[], PortError>>;
  readFiles(
    commit: string,
    paths: readonly string[],
  ): Promise<Result<Map<string, string>, PortError>>;
  /** The renames and the copies from `base` to `head`. */
  changes(base: string, head: string): Promise<Result<GitChanges, PortError>>;
}

export type ImportVia = 'static' | 'dynamic' | 'url';

export interface RawImport {
  specifier: string;
  via: ImportVia;
}

export interface ModuleFacts {
  path: string;
  /** Lines that are not blank. */
  loc: number;
  exports: number;
  imports: RawImport[];
  /**
   * The specifiers that the module re-exports. It is not empty only when the module
   * has no other statement than imports and re-exports.
   */
  reexports: string[];
}

/** The targets are relative to the root of the code base. */
export interface PathAlias {
  pattern: string;
  targets: string[];
}

export interface ScanInput {
  sources: ReadonlyMap<string, string>;
  tsconfig: string | undefined;
}

/**
 * The result of a scan. `program` is the handle of the type checker.
 * Its type belongs to the scanner, so the core does not import the compiler.
 */
export interface ScanResult<Program> {
  program: Program;
  modules: ModuleFacts[];
  aliases: PathAlias[];
}

export interface ModuleScanner<Program> {
  scan(input: ScanInput): Result<ScanResult<Program>, PortError>;
}
