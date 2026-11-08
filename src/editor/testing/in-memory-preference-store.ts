/**
 * `InMemoryPreferenceStore` — a fake `PreferenceStore`. The sections go
 * through a copy, like the real adapter, so a test cannot share an object by accident.
 */

import { ok, type Result, type StorageError } from '@codeblocks/core/modeling';
import type { PreferenceStore } from '../ports';

export class InMemoryPreferenceStore implements PreferenceStore {
  private sections: Record<string, boolean> = {};

  loadCollapsedSections(): Result<Record<string, boolean>, StorageError> {
    return ok({ ...this.sections });
  }

  saveCollapsedSections(sections: Record<string, boolean>): Result<void, StorageError> {
    this.sections = { ...sections };
    return ok(undefined);
  }
}
