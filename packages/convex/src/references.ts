import ts from 'typescript';
import { API_NAMES, isApiModule } from './convex-paths';
import { importedFrom, symbolOf } from './ts-helpers';

export interface ApiReference {
  node: ts.Node;
  /** The names after `api` or `internal`, for example `['billing', 'invoices', 'list']`. */
  segments: string[];
}

function isApiIdentifier(checker: ts.TypeChecker, node: ts.Identifier): boolean {
  if (!API_NAMES.has(node.text)) return false;
  const declaration = symbolOf(checker, node)?.declarations?.[0];
  const imported = declaration && importedFrom(declaration);
  return (
    imported !== undefined &&
    isApiModule(imported.specifier) &&
    API_NAMES.has(imported.name)
  );
}

function chainOf(node: ts.PropertyAccessExpression): ts.Identifier | undefined {
  let current: ts.Expression = node;
  while (ts.isPropertyAccessExpression(current)) current = current.expression;
  return ts.isIdentifier(current) ? current : undefined;
}

function segmentsOf(node: ts.PropertyAccessExpression): string[] {
  const names: string[] = [];
  let current: ts.Expression = node;
  while (ts.isPropertyAccessExpression(current)) {
    names.unshift(current.name.text);
    current = current.expression;
  }
  return names;
}

export function findApiReferences(
  sf: ts.SourceFile,
  checker: ts.TypeChecker,
): ApiReference[] {
  const found: ApiReference[] = [];
  const visit = (node: ts.Node): void => {
    const isOuter =
      ts.isPropertyAccessExpression(node) &&
      !(ts.isPropertyAccessExpression(node.parent) && node.parent.expression === node);
    const root = isOuter ? chainOf(node) : undefined;
    if (isOuter && root && isApiIdentifier(checker, root)) {
      found.push({ node, segments: segmentsOf(node) });
      return;
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return found;
}
