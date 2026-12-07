import ts from 'typescript';
import type { Builder, BuilderResolver } from './builders';

export interface FunctionDeclaration extends Builder {
  name: string;
  call: ts.CallExpression;
  declaration: ts.Node;
}

const hasExportModifier = (node: ts.VariableStatement): boolean =>
  (ts.getModifiers(node) ?? []).some((m) => m.kind === ts.SyntaxKind.ExportKeyword);

function exportClauseNames(sf: ts.SourceFile): Map<string, string> {
  const names = new Map<string, string>();
  for (const statement of sf.statements) {
    if (!ts.isExportDeclaration(statement) || statement.moduleSpecifier) continue;
    if (!statement.exportClause || !ts.isNamedExports(statement.exportClause)) continue;
    for (const element of statement.exportClause.elements) {
      names.set((element.propertyName ?? element.name).text, element.name.text);
    }
  }
  return names;
}

function fromStatement(
  statement: ts.VariableStatement,
  resolver: BuilderResolver,
  clause: ReadonlyMap<string, string>,
): FunctionDeclaration[] {
  const exported = hasExportModifier(statement);
  const found: FunctionDeclaration[] = [];
  for (const declaration of statement.declarationList.declarations) {
    const init = declaration.initializer;
    if (!ts.isIdentifier(declaration.name) || !init || !ts.isCallExpression(init))
      continue;
    const builder = resolver.builderOf(init.expression);
    if (!builder) continue;
    const local = declaration.name.text;
    // A route of `http.ts` can use an `httpAction` that the module does not export.
    const name = exported
      ? local
      : (clause.get(local) ?? (builder.functionKind === 'http' ? local : undefined));
    if (name !== undefined) found.push({ ...builder, name, call: init, declaration });
  }
  return found;
}

export function findFunctions(
  sf: ts.SourceFile,
  resolver: BuilderResolver,
): FunctionDeclaration[] {
  const clause = exportClauseNames(sf);
  const found: FunctionDeclaration[] = [];
  for (const statement of sf.statements) {
    if (ts.isVariableStatement(statement)) {
      found.push(...fromStatement(statement, resolver, clause));
    } else if (
      ts.isExportAssignment(statement) &&
      ts.isCallExpression(statement.expression)
    ) {
      const builder = resolver.builderOf(statement.expression.expression);
      if (builder) {
        found.push({
          ...builder,
          name: 'default',
          call: statement.expression,
          declaration: statement,
        });
      }
    }
  }
  return found;
}
