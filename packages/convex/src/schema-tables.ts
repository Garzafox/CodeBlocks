import ts from 'typescript';
import { propertyNameOf, stringValue } from './ts-helpers';

/** The table of a validator such as `v.id('users')` or `v.optional(v.id('users'))`. */
export function idTableOfValidator(expression: ts.Expression): string | undefined {
  if (
    !ts.isCallExpression(expression) ||
    !ts.isPropertyAccessExpression(expression.expression)
  ) {
    return undefined;
  }
  const name = expression.expression.name.text;
  if (name === 'id') return stringValue(expression.arguments[0]);
  if (name === 'optional' || name === 'nullable' || name === 'array') {
    const inner = expression.arguments[0];
    return inner ? idTableOfValidator(inner) : undefined;
  }
  return undefined;
}

export type TableFields = ReadonlyMap<string, ReadonlyMap<string, string>>;

const asObject = (node: ts.Node | undefined): ts.ObjectLiteralExpression | undefined =>
  node && ts.isObjectLiteralExpression(node) ? node : undefined;

/** The call `defineTable(...)` at the start of `defineTable(...).index(...)`. */
function defineTableCall(init: ts.Expression): ts.CallExpression | undefined {
  let current = init;
  while (
    ts.isCallExpression(current) &&
    ts.isPropertyAccessExpression(current.expression)
  ) {
    current = current.expression.expression;
  }
  return ts.isCallExpression(current) &&
    ts.isIdentifier(current.expression) &&
    current.expression.text === 'defineTable'
    ? current
    : undefined;
}

/** The fields of `defineTable({ ... })` or `defineTable(v.object({ ... }))`. */
function fieldsOf(call: ts.CallExpression): ts.ObjectLiteralExpression | undefined {
  const first = call.arguments[0];
  if (first && ts.isCallExpression(first)) return asObject(first.arguments[0]);
  return asObject(first);
}

function idFieldsOf(
  definition: ts.ObjectLiteralExpression | undefined,
): Map<string, string> {
  const fields = new Map<string, string>();
  for (const property of definition?.properties ?? []) {
    if (!ts.isPropertyAssignment(property)) continue;
    const field = propertyNameOf(property.name);
    const table = idTableOfValidator(property.initializer);
    if (field !== undefined && table !== undefined) fields.set(field, table);
  }
  return fields;
}

/**
 * Each property that holds a `defineTable(...)` call is a table. The tables can be in
 * `schema.ts` or in files that `schema.ts` spreads into `defineSchema`.
 */
export function readSchemaTables(sf: ts.SourceFile): Map<string, Map<string, string>> {
  const tables = new Map<string, Map<string, string>>();
  const visit = (node: ts.Node): void => {
    if (ts.isPropertyAssignment(node)) {
      const name = propertyNameOf(node.name);
      const call = defineTableCall(node.initializer);
      if (name !== undefined && call) tables.set(name, idFieldsOf(fieldsOf(call)));
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return tables;
}
