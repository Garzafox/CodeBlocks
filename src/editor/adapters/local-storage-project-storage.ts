/**
 * `LocalStorageProjectStorage` keeps the project in `localStorage`.
 */

import {
  adapterFail,
  causeText,
  ok,
  serializeProject,
  type Project,
  type Result,
  type StorageError,
} from '@codeblocks/core/modeling';
import { parseProjectJson } from '@codeblocks/core/schemas';
import type { ProjectStorage } from '../ports';

export const PROJECT_STORAGE_KEY = 'codeblocks.project.v1';

export class LocalStorageProjectStorage implements ProjectStorage {
  load(): Result<Project | null, StorageError> {
    let raw: string | null;
    try {
      raw = localStorage.getItem(PROJECT_STORAGE_KEY);
    } catch (cause) {
      return adapterFail('unavailable', causeText(cause), cause);
    }
    if (!raw) return ok(null);
    const project = parseProjectJson(raw);
    if (!project.ok) return adapterFail('invalid-record', project.error.message);
    return ok(project.value);
  }

  save(project: Project): Result<void, StorageError> {
    try {
      localStorage.setItem(PROJECT_STORAGE_KEY, serializeProject(project));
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
