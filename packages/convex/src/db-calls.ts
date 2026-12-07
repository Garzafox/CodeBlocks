import ts from 'typescript';

export const READ_OPERATIONS: ReadonlySet<string> = new Set(['get', 'query']);
export const WRITE_OPERATIONS: ReadonlySet<string> = new Set([
  'insert',
  'patch',
  'replace',
  'delete',
]);

/** `ctx.db.normalizeId('t', text)` gives an id of the table `t`. It does not read or write. */
export const ID_OPERATION = 'normalizeId';

export interface DbCall {
  call: ts.CallExpression;
  operation: string;
}

function isDbReceiver(node: ts.Expression): boolean {
  if (ts.isIdentifier(node)) return node.text === 'db';
  return ts.isPropertyAccessExpression(node) && node.name.text === 'db';
}

export function dbCallOf(node: ts.Node): DbCall | undefined {
  if (!ts.isCallExpression(node) || !ts.isPropertyAccessExpression(node.expression)) {
    return undefined;
  }
  const operation = node.expression.name.text;
  const known =
    READ_OPERATIONS.has(operation) ||
    WRITE_OPERATIONS.has(operation) ||
    operation === ID_OPERATION;
  return known && isDbReceiver(node.expression.expression)
    ? { call: node, operation }
    : undefined;
}
