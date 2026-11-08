/**
 * `LocalStoragePreferenceStore` keeps small user settings in `localStorage`.
 * The text in the storage is not trusted: a schema checks it on each read.
 */

import {
  adapterFail,
  causeText,
  ok,
  type Result,
  type StorageError,
} from '@codeblocks/core/modeling';
import { parseCollapsedSections } from '@codeblocks/core/schemas';
import type { PreferenceStore } from '../ports';

export const COLLAPSED_SECTIONS_KEY = 'codeblocks.palette.collapsed.v1';

export class LocalStoragePreferenceStore implements PreferenceStore {
  loadCollapsedSections(): Result<Record<string, boolean>, StorageError> {
    let raw: string | null;
    try {
      raw = localStorage.getItem(COLLAPSED_SECTIONS_KEY);
    } catch (cause) {
      return adapterFail('unavailable', causeText(cause), cause);
    }
    if (raw === null) return ok({});
    let json: unknown;
    try {
      json = JSON.parse(raw);
    } catch (cause) {
      return adapterFail('invalid-record', causeText(cause), cause);
    }
    const sections = parseCollapsedSections(json);
    return sections.ok ? sections : adapterFail('invalid-record', sections.error.message);
  }

  saveCollapsedSections(sections: Record<string, boolean>): Result<void, StorageError> {
    try {
      localStorage.setItem(COLLAPSED_SECTIONS_KEY, JSON.stringify(sections));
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
