/**
 * The error value of a rejected command.
 * A rejected command leaves the aggregate unchanged.
 */

import { err, type Err } from './result';

/** The name of a rule that is true for each valid project. See ADR 0004. */
export type InvariantName =
  | 'uniqueNames'
  | 'entryIsMain'
  | 'acyclic'
  | 'oneEdgePerInputPort'
  | 'atMostOneOutput'
  | 'edgesWellFormed'
  | 'uniqueIds'
  | 'uniqueInputNames'
  | 'definitionKeysMatchIds';

export type DomainErrorCode =
  | InvariantName
  | 'invalid-project'
  | 'unknown-definition'
  | 'not-a-graph-definition'
  | 'not-a-code-definition'
  | 'unknown-node'
  | 'unknown-edge'
  | 'duplicate-definition-id'
  | 'duplicate-name'
  | 'second-output-node'
  | 'entry-input-node'
  | 'entry-protected'
  | 'definition-in-use'
  | 'invalid-edge';

export interface DomainError {
  code: DomainErrorCode;
  message: string;
  /** More data for the code, for example the reason for a rejected edge. */
  detail?: string;
}

export function domainError(
  code: DomainErrorCode,
  message: string,
  detail?: string,
): DomainError {
  return detail === undefined ? { code, message } : { code, message, detail };
}

/** A failed result that holds a domain error. */
export function fail(
  code: DomainErrorCode,
  message: string,
  detail?: string,
): Err<DomainError> {
  return err(domainError(code, message, detail));
}

// ---------------------------------------------------------------------------
// Adapter errors (ADR 0006)
// ---------------------------------------------------------------------------

/**
 * The error value of a service port. An adapter catches the errors of its
 * library and returns this value. `kind` is a closed set for each port.
 * `cause` holds the original error for the log. Do not show it to the user.
 */
export interface AdapterError<K extends string> {
  kind: K;
  message: string;
  cause?: unknown;
}

export function adapterError<K extends string>(
  kind: K,
  message: string,
  cause?: unknown,
): AdapterError<K> {
  return cause === undefined ? { kind, message } : { kind, message, cause };
}

/** A failed result that holds an adapter error. */
export function adapterFail<K extends string>(
  kind: K,
  message: string,
  cause?: unknown,
): Err<AdapterError<K>> {
  return err(adapterError(kind, message, cause));
}

/** The text of a caught value. Use it for the `message` of an adapter error. */
export function causeText(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

/** Errors of the runtime adapter, before a run starts. */
export type RuntimeError = AdapterError<'transpile-failed' | 'worker-failed'>;
/** Errors of the type service adapter. */
export type TypeServiceError = AdapterError<'libs-unavailable' | 'failed'>;
/** Errors of the storage adapters (IndexedDB and localStorage). */
export type StorageError = AdapterError<
  'unavailable' | 'quota-exceeded' | 'invalid-record' | 'failed'
>;
/** Errors of the export adapter. */
export type ExportError = AdapterError<'zip-failed'>;
/** Errors of the download adapter. */
export type DownloadError = AdapterError<'failed'>;
