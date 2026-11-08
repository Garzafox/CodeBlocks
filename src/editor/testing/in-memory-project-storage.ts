/**
 * `InMemoryProjectStorage` — a fake `ProjectStorage` that keeps one project in memory.
 */

import type { Project, Result, StorageError } from '@codeblocks/core/modeling';
import { ok } from '@codeblocks/core/modeling';
import type { ProjectStorage } from '../ports';

export class InMemoryProjectStorage implements ProjectStorage {
  private saved: Project | null;

  constructor(initial: Project | null = null) {
    this.saved = initial === null ? null : structuredClone(initial);
  }

  load(): Result<Project | null, StorageError> {
    return ok(this.saved === null ? null : structuredClone(this.saved));
  }

  save(project: Project): Result<void, StorageError> {
    this.saved = structuredClone(project);
    return ok(undefined);
  }
}
