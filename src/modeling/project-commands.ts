/**
 * Commands on the definitions of a project. See ADR 0004.
 * Each command is pure. It returns the new project or a domain error.
 */

import { fail, type DomainError } from './errors';
import { graphViolations } from './invariants';
import { uniqueDefinitionName } from './naming';
import { err, ok, type Result } from './result';
import type { Definition, DefinitionId, DefinitionIndex, Project } from './types';

type Edit = Result<Project, DomainError>;

function withDefinition(project: Project, def: Definition): Project {
  return { ...project, definitions: { ...project.definitions, [def.id]: def } };
}

/** Add a definition. The id is new. The name is not used by another definition.
 * A graph definition must break no graph rule. */
export function addDefinition(project: Project, def: Definition): Edit {
  if (project.definitions[def.id]) {
    return fail('duplicate-definition-id', `The id ${def.id} is already in use.`);
  }
  const clash = Object.values(project.definitions).some((d) => d.name === def.name);
  if (clash) return fail('duplicate-name', `The name ${def.name} is already in use.`);
  if (def.kind === 'graph') {
    const [first] = graphViolations(def);
    if (first) return err(first);
  }
  return ok(withDefinition(project, def));
}

/** Rename a definition. A name that another definition or the library uses
 * gets a number. A definition that gets its own name keeps it.
 * The entry keeps the name `main`. */
export function renameDefinition(
  project: Project,
  index: DefinitionIndex,
  id: DefinitionId,
  name: string,
): Edit {
  const def = project.definitions[id];
  if (!def) return fail('unknown-definition', `There is no definition ${id}.`);
  if (id === project.entryDefId) {
    return fail('entry-protected', 'The entry keeps the name main.');
  }
  const merged: DefinitionIndex = {
    get: index.get,
    all: () => [
      ...Object.values(project.definitions),
      ...index.all().filter((d) => !project.definitions[d.id]),
    ],
  };
  const clean = uniqueDefinitionName(merged, name, id);
  return ok(withDefinition(project, { ...def, name: clean }));
}

function isUsedByOthers(project: Project, id: DefinitionId): boolean {
  return Object.values(project.definitions).some(
    (other) =>
      other.kind === 'graph' &&
      other.id !== id &&
      other.body.nodes.some((n) => n.defId === id),
  );
}

/** Delete a definition. It is rejected for the entry,
 * and while a node in another definition uses it. */
export function deleteDefinition(project: Project, id: DefinitionId): Edit {
  if (!project.definitions[id]) {
    return fail('unknown-definition', `There is no definition ${id}.`);
  }
  if (id === project.entryDefId) {
    return fail('entry-protected', 'The entry definition cannot be deleted.');
  }
  if (isUsedByOthers(project, id)) {
    return fail('definition-in-use', 'A node in another definition uses it.');
  }
  const definitions = { ...project.definitions };
  delete definitions[id];
  return ok({ ...project, definitions });
}

/** Replace the source of a code definition. */
export function updateCode(project: Project, id: DefinitionId, code: string): Edit {
  const def = project.definitions[id];
  if (!def) return fail('unknown-definition', `There is no definition ${id}.`);
  if (def.kind !== 'code') {
    return fail('not-a-code-definition', `${def.name} is a graph definition.`);
  }
  return ok(withDefinition(project, { ...def, code }));
}
