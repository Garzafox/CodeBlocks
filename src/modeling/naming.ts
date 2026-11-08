/**
 * Unique names for definitions and for input nodes.
 */

import { sanitizeIdentifier } from './ids';
import type { DefinitionId, DefinitionIndex, GraphBody, NodeId } from './types';

/** The base name, or the base name with the first free number from 2.
 * The definition `exceptId` does not count: renaming it to its own name keeps the name. */
export function uniqueDefinitionName(
  index: DefinitionIndex,
  base: string,
  exceptId?: DefinitionId,
): string {
  const taken = new Set(
    index
      .all()
      .filter((d) => d.id !== exceptId)
      .map((d) => d.name),
  );
  const clean = sanitizeIdentifier(base);
  let name = clean;
  let i = 2;
  while (taken.has(name)) name = `${clean}${i++}`;
  return name;
}

/** The parameter name, or the name with the first free number from 2.
 * The input node `exceptId` does not count. */
export function uniqueInputName(
  body: GraphBody,
  base: string,
  exceptId?: NodeId,
): string {
  const used = new Set(
    body.nodes
      .filter((n) => n.kind === 'input' && n.id !== exceptId)
      .map((n) => n.portName),
  );
  const clean = sanitizeIdentifier(base);
  let name = clean;
  let i = 2;
  while (used.has(name)) name = `${clean}${i++}`;
  return name;
}
