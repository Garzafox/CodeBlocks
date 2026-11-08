/**
 * `FakeTypeService` — a fake `TypeService`. It checks no types.
 * A test sets the result and the candidate error.
 */

import {
  err,
  ok,
  type GeneratedFile,
  type Result,
  type SpanMap,
  type TypecheckResult,
  type TypeService,
  type TypeServiceError,
} from '../../modeling';

export class FakeTypeService implements TypeService {
  result: TypecheckResult = {
    edgeErrors: {},
    portTypes: {},
    defErrors: {},
    fileDiagnostics: {},
  };
  /** The error that `checkCandidate` returns. `null` means that the edge is valid. */
  candidateError: string | null = null;
  /** When set, each call returns this error. */
  failWith: TypeServiceError | null = null;
  readonly updates: GeneratedFile[][] = [];
  readonly candidateChecks: string[] = [];

  update(files: GeneratedFile[]): Result<TypecheckResult, TypeServiceError> {
    this.updates.push(files);
    return this.failWith ? err(this.failWith) : ok(this.result);
  }

  checkCandidate(
    _files: GeneratedFile[],
    _spans: SpanMap,
    edgeId: string,
  ): Result<string | null, TypeServiceError> {
    this.candidateChecks.push(edgeId);
    return this.failWith ? err(this.failWith) : ok(this.candidateError);
  }
}
