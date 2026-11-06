/**
 * Project (de)serialization + localStorage persistence. Run history lives in
 * IndexedDB (engine/history); the project itself is small JSON.
 */

import type { Project } from './types';

const STORAGE_KEY = 'codeblocks.project.v1';

export function serializeProject(project: Project): string {
  return JSON.stringify({ version: 1, project }, null, 2);
}

export function deserializeProject(json: string): Project | null {
  try {
    const parsed = JSON.parse(json);
    const project = parsed?.project ?? parsed;
    if (
      typeof project?.entryDefId === 'string' &&
      project?.definitions &&
      typeof project.definitions === 'object' &&
      project.definitions[project.entryDefId]
    ) {
      return project as Project;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveToLocalStorage(project: Project): void {
  try {
    localStorage.setItem(STORAGE_KEY, serializeProject(project));
  } catch {
    // Quota/private-mode failures are non-fatal.
  }
}

export function loadFromLocalStorage(): Project | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? deserializeProject(raw) : null;
  } catch {
    return null;
  }
}

export function clearLocalStorage(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}
