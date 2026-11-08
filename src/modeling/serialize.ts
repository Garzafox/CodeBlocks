/**
 * Project serialization. The storage adapters save the text.
 * Reading a project is a trust boundary: see `parseProjectJson` in `src/schemas`.
 */

import type { Project } from './types';

export function serializeProject(project: Project): string {
  return JSON.stringify({ version: 1, project }, null, 2);
}
