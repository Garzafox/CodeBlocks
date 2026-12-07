import ts from 'typescript';

const ROUTE_BUILDERS: ReadonlySet<string> = new Set([
  'createFileRoute',
  'createLazyFileRoute',
]);

export interface FoundRoute {
  path: string | undefined;
}

function importedName(checker: ts.TypeChecker, node: ts.Identifier): string | undefined {
  const declaration = checker.getSymbolAtLocation(node)?.declarations?.[0];
  if (!declaration || !ts.isImportSpecifier(declaration)) return undefined;
  const from = declaration.parent.parent.parent.moduleSpecifier;
  if (!ts.isStringLiteralLike(from) || !from.text.startsWith('@tanstack/'))
    return undefined;
  return (declaration.propertyName ?? declaration.name).text;
}

function builderCall(
  call: ts.CallExpression,
  checker: ts.TypeChecker,
): ts.CallExpression | undefined {
  const inner = call.expression;
  if (!ts.isCallExpression(inner) || !ts.isIdentifier(inner.expression)) return undefined;
  const name = importedName(checker, inner.expression);
  return name !== undefined && ROUTE_BUILDERS.has(name) ? inner : undefined;
}

export function findRoutes(sf: ts.SourceFile, checker: ts.TypeChecker): FoundRoute[] {
  const found: FoundRoute[] = [];
  const visit = (node: ts.Node): void => {
    const builder = ts.isCallExpression(node) ? builderCall(node, checker) : undefined;
    if (builder) {
      const first = builder.arguments[0];
      found.push({
        path: first && ts.isStringLiteralLike(first) ? first.text : undefined,
      });
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return found;
}
