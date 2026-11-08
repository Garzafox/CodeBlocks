/**
 * `FakeTypeService` — a fake `TypeService`. It checks no types.
 * A test sets the result and the candidate error.
 */

import type {
  GeneratedFile,
  SpanMap,
  TypecheckResult,
  TypeService,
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
  readonly updates: GeneratedFile[][] = [];
  readonly candidateChecks: string[] = [];

  update(files: GeneratedFile[]): TypecheckResult {
    this.updates.push(files);
    return this.result;
  }

  checkCandidate(
    _files: GeneratedFile[],
    _spans: SpanMap,
    edgeId: string,
  ): string | null {
    this.candidateChecks.push(edgeId);
    return this.candidateError;
  }
}
