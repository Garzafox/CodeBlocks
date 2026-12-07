/** Small helpers for the TypeScript syntax tree. They do not know Convex. */

import ts from 'typescript';

export const stringValue = (node: ts.Node | undefined): string | undefined =>
  node && ts.isStringLiteralLike(node) ? node.text : undefined;

export function unwrap(node: ts.Expression): ts.Expression {
  let current = node;
  while (
    ts.isAwaitExpression(current) ||
    ts.isParenthesizedExpression(current) ||
    ts.isNonNullExpression(current) ||
    ts.isAsExpression(current) ||
    ts.isSatisfiesExpression(current)
  ) {
    current = current.expression;
  }
  return current;
}

export const propertyNameOf = (
  name: ts.PropertyName | ts.BindingName,
): string | undefined =>
  ts.isIdentifier(name) || ts.isStringLiteralLike(name) ? name.text : undefined;

export function propertyOf(
  object: ts.ObjectLiteralExpression,
  name: string,
): ts.Expression | undefined {
  for (const property of object.properties) {
    if (ts.isPropertyAssignment(property) && propertyNameOf(property.name) === name) {
      return property.initializer;
    }
    if (ts.isShorthandPropertyAssignment(property) && property.name.text === name) {
      return property.name;
    }
  }
  return undefined;
}

export function symbolOf(checker: ts.TypeChecker, node: ts.Node): ts.Symbol | undefined {
  if (ts.isShorthandPropertyAssignment(node.parent) && node.parent.name === node) {
    return checker.getShorthandAssignmentValueSymbol(node.parent);
  }
  return checker.getSymbolAtLocation(node);
}

function exportOf(
  checker: ts.TypeChecker,
  specifier: ts.Expression | undefined,
  name: string,
): ts.Symbol | undefined {
  const moduleSymbol = specifier && checker.getSymbolAtLocation(specifier);
  if (!moduleSymbol) return undefined;
  return checker.getExportsOfModule(moduleSymbol).find((item) => item.name === name);
}

/**
 * One step along a chain of imports and re-exports. The type checker does not resolve a chain
 * that ends in a module without types, so the code walks it one step at a time.
 */
export function stepAlias(
  checker: ts.TypeChecker,
  symbol: ts.Symbol,
): ts.Symbol | undefined {
  const declaration = symbol.declarations?.[0];
  if (!declaration) return undefined;
  if (ts.isImportSpecifier(declaration)) {
    const name = (declaration.propertyName ?? declaration.name).text;
    return exportOf(checker, declaration.parent.parent.parent.moduleSpecifier, name);
  }
  if (ts.isImportClause(declaration)) {
    return exportOf(checker, declaration.parent.moduleSpecifier, 'default');
  }
  if (ts.isExportSpecifier(declaration)) {
    const name = (declaration.propertyName ?? declaration.name).text;
    const from = declaration.parent.parent.moduleSpecifier;
    return from
      ? exportOf(checker, from, name)
      : checker.getExportSpecifierLocalTargetSymbol(declaration);
  }
  return undefined;
}

export function importedFrom(
  declaration: ts.Declaration,
): { name: string; specifier: string } | undefined {
  if (!ts.isImportSpecifier(declaration)) return undefined;
  const importDeclaration = declaration.parent.parent.parent;
  const specifier = stringValue(importDeclaration.moduleSpecifier);
  if (specifier === undefined) return undefined;
  return { name: (declaration.propertyName ?? declaration.name).text, specifier };
}

export function lineAndText(node: ts.Node, sf: ts.SourceFile): string {
  return node.getText(sf).replace(/\s+/g, ' ');
}

const MAX_ALIAS_STEPS = 8;

export function aliasChain(checker: ts.TypeChecker, symbol: ts.Symbol): ts.Symbol[] {
  const chain = [symbol];
  for (let step = 0; step < MAX_ALIAS_STEPS; step++) {
    const next = stepAlias(checker, chain[chain.length - 1]);
    if (!next || chain.includes(next)) break;
    chain.push(next);
  }
  return chain;
}

export type FunctionBody =
  ts.FunctionDeclaration | ts.FunctionExpression | ts.ArrowFunction;

const isFunctionBody = (node: ts.Node): node is FunctionBody =>
  ts.isFunctionDeclaration(node) ||
  ts.isFunctionExpression(node) ||
  ts.isArrowFunction(node);

export function functionOfCall(
  checker: ts.TypeChecker,
  call: ts.CallExpression,
): FunctionBody | undefined {
  if (!ts.isIdentifier(call.expression)) return undefined;
  const symbol = symbolOf(checker, call.expression);
  for (const step of symbol ? aliasChain(checker, symbol) : []) {
    for (const declaration of step.declarations ?? []) {
      const init = ts.isVariableDeclaration(declaration)
        ? declaration.initializer
        : declaration;
      if (init && isFunctionBody(init)) return init;
    }
  }
  return undefined;
}

/** The expressions that a function returns. Nested functions are not read. */
export function returnedExpressions(fn: FunctionBody): ts.Expression[] {
  if (ts.isArrowFunction(fn) && !ts.isBlock(fn.body)) return [fn.body];
  const found: ts.Expression[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isFunctionLike(node)) return;
    if (ts.isReturnStatement(node) && node.expression)
      found.push(unwrap(node.expression));
    ts.forEachChild(node, visit);
  };
  if (fn.body) visit(fn.body);
  return found;
}
