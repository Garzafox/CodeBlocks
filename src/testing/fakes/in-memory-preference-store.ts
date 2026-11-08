/**
 * `InMemoryPreferenceStore` — a fake `PreferenceStore`. Values go through
 * JSON, like the real adapter, so a test cannot share an object by accident.
 */

import { ok, type Result, type StorageError } from '../../modeling';
import type { PreferenceStore } from '../../editor';

export class InMemoryPreferenceStore implements PreferenceStore {
  private readonly values = new Map<string, string>();

  get(key: string): Result<unknown, StorageError> {
    const raw = this.values.get(key);
    return ok(raw === undefined ? undefined : (JSON.parse(raw) as unknown));
  }

  set(key: string, value: unknown): Result<void, StorageError> {
    this.values.set(key, JSON.stringify(value));
    return ok(undefined);
  }
}
