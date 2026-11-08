/**
 * Project (de)serialization. The storage adapters save and load the text.
 */

import { fail, type DomainError } from './errors';
import { validateProject } from './invariants';
import type { Result } from './result';
import type { Project } from './types';

export function serializeProject(project: Project): string {
  return JSON.stringify({ version: 1, project }, null, 2);
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null;

function isDefinitionShape(def: unknown): boolean {
  if (!isRecord(def) || typeof def.id !== 'string' || typeof def.name !== 'string') {
    return false;
  }
  if (def.kind === 'code') return typeof def.code === 'string';
  const body = def.body;
  return (
    def.kind === 'graph' &&
    isRecord(body) &&
    Array.isArray(body.nodes) &&
    Array.isArray(body.edges)
  );
}

function isProjectShape(value: unknown): value is Project {
  return (
    isRecord(value) &&
    typeof value.entryDefId === 'string' &&
    isRecord(value.definitions) &&
    Object.values(value.definitions).every(isDefinitionShape)
  );
}

/** Read a project from JSON. The project must have the right shape
 * and must keep all the aggregate rules (see `validateProject`). */
export function deserializeProject(json: string): Result<Project, DomainError> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return fail('invalid-project', 'The text is not valid JSON.');
  }
  const project = isRecord(parsed) && 'project' in parsed ? parsed.project : parsed;
  if (!isProjectShape(project)) {
    return fail('invalid-project', 'The JSON does not have the shape of a project.');
  }
  return validateProject(project);
}
