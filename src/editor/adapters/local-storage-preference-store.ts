/**
 * `LocalStoragePreferenceStore` keeps small user settings in `localStorage`.
 * Each value is JSON. The reader of a value checks its shape.
 */

import {
  adapterFail,
  causeText,
  ok,
  type Result,
  type StorageError,
} from '../../modeling';
import type { PreferenceStore } from '../ports';

export class LocalStoragePreferenceStore implements PreferenceStore {
  get(key: string): Result<unknown, StorageError> {
    let raw: string | null;
    try {
      raw = localStorage.getItem(key);
    } catch (cause) {
      return adapterFail('unavailable', causeText(cause), cause);
    }
    if (raw === null) return ok(undefined);
    try {
      return ok(JSON.parse(raw) as unknown);
    } catch (cause) {
      return adapterFail('invalid-record', causeText(cause), cause);
    }
  }

  set(key: string, value: unknown): Result<void, StorageError> {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return ok(undefined);
    } catch (cause) {
      const quota = cause instanceof DOMException && cause.name === 'QuotaExceededError';
      return adapterFail(
        quota ? 'quota-exceeded' : 'unavailable',
        causeText(cause),
        cause,
      );
    }
  }
}
