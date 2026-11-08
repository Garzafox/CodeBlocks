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
