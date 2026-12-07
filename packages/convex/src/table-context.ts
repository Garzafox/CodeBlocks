import ts from 'typescript';
import type { TableFields } from './schema-tables';

export interface NodeSet {
  has(node: ts.Node): boolean;
}

export interface TableContext {
  checker: ts.TypeChecker;
  schema: TableFields;
  /** The builder calls of the registered Convex functions. */
  registered: NodeSet;
}

export const MAX_DEPTH = 8;

export function ownerOf(
  node: ts.Node,
  registered: NodeSet,
): ts.CallExpression | undefined {
  for (let current: ts.Node | undefined = node; current; current = current.parent) {
    if (registered.has(current) && ts.isCallExpression(current)) return current;
  }
  return undefined;
}
