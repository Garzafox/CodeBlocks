/**
 * Schema of a saved or imported project (the shape only).
 * `parseProjectJson` checks the shape first, and then the invariants of Modeling.
 *
 * The schema is tolerant: a field that old data may lack gets a default value.
 * A key that the schema does not know leaves the value.
 */

import * as v from 'valibot';
import { fail, validateProject, type DomainError, type Project } from '../modeling';
import { parseWith, plainRecord } from './parse';
import type { Result } from '../modeling';

const portRef = v.object({ node: v.string(), port: v.string() });

const edgeSchema = v.object({ id: v.string(), from: portRef, to: portRef });

const nodeSchema = v.object({
  id: v.string(),
  kind: v.picklist(['call', 'literal', 'input', 'output', 'fnref']),
  x: v.number(),
  y: v.number(),
  defId: v.optional(v.string()),
  literalType: v.optional(v.picklist(['number', 'string', 'boolean', 'json'])),
  literalValue: v.optional(v.unknown()),
  portName: v.optional(v.string()),
  declaredType: v.optional(v.string()),
});

const definitionBase = {
  id: v.string(),
  name: v.string(),
  description: v.optional(v.string()),
  category: v.optional(v.string()),
  origin: v.optional(v.picklist(['library', 'user']), 'user'),
};

const definitionSchema = v.variant('kind', [
  v.object({
    ...definitionBase,
    kind: v.literal('code'),
    code: v.string(),
    isEffect: v.optional(v.boolean()),
    isAsync: v.optional(v.boolean()),
    lazyPorts: v.optional(v.array(v.string())),
  }),
  v.object({
    ...definitionBase,
    kind: v.literal('graph'),
    body: v.object({ nodes: v.array(nodeSchema), edges: v.array(edgeSchema) }),
    returnType: v.optional(v.string()),
  }),
]);

export const projectSchema: v.GenericSchema<unknown, Project> = v.object({
  name: v.string(),
  entryDefId: v.string(),
  definitions: plainRecord(definitionSchema),
});

/** Checks the shape of an object that came from outside. */
export function parseProject(input: unknown): Result<Project, DomainError> {
  const parsed = parseWith(projectSchema, input);
  return parsed.ok ? parsed : fail('invalid-project', parsed.error.message);
}

/**
 * Reads a project from JSON text. The text is either `{ version, project }`
 * (see `serializeProject`) or the project itself.
 * The text must have the shape of a project, and the project must keep
 * all the invariants of Modeling (ADR 0004).
 */
export function parseProjectJson(json: string): Result<Project, DomainError> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return fail('invalid-project', 'The text is not valid JSON.');
  }
  const candidate =
    typeof parsed === 'object' && parsed !== null && 'project' in parsed
      ? parsed.project
      : parsed;
  const shaped = parseProject(candidate);
  return shaped.ok ? validateProject(shaped.value) : shaped;
}
