/**
 * Finds the table of a `ctx.db` call. `ctx.db.patch(id, ...)` has no table name,
 * so the code follows the id back to a place that names the table:
 * a type `Id<"t">`, a validator `v.id("t")` in `args`, an insert, or a document of a query.
 * The type checker links each name to its declaration, also across modules.
 */

import ts from 'typescript';
import { declaredTypeOf } from './declared-types';
import { ID_OPERATION, dbCallOf } from './db-calls';
import { idTableOfValidator } from './schema-tables';
import { MAX_DEPTH, ownerOf, type TableContext } from './table-context';
import { tableOfDocType, tableOfIdType } from './table-types';
import {
  functionOfCall,
  propertyNameOf,
  propertyOf,
  returnedExpressions,
  stringValue,
  symbolOf,
  unwrap,
} from './ts-helpers';

const ARRAY_CALLBACKS = new Set([
  'map',
  'filter',
  'find',
  'forEach',
  'some',
  'every',
  'flatMap',
]);

/** Methods whose result still holds the documents of the table of the receiver. */
const KEEPS_DOCUMENTS = new Set([
  'withIndex',
  'withSearchIndex',
  'filter',
  'order',
  'first',
  'unique',
  'collect',
  'take',
  'paginate',
  'find',
  'slice',
  'at',
  'sort',
  'reverse',
]);

const declarationsOf = (ctx: TableContext, node: ts.Node): ts.Declaration[] =>
  symbolOf(ctx.checker, node)?.declarations ?? [];

/** The object of validators of `args`. It can be a name, for example `args: vPhotoKey`. */
function argsObjectOf(
  node: ts.Expression | undefined,
  ctx: TableContext,
): ts.ObjectLiteralExpression | undefined {
  if (node && ts.isObjectLiteralExpression(node)) return node;
  if (!node || !ts.isIdentifier(node)) return undefined;
  const declaration = declarationsOf(ctx, node)[0];
  const init =
    declaration && ts.isVariableDeclaration(declaration)
      ? declaration.initializer
      : undefined;
  return init && ts.isObjectLiteralExpression(init) ? init : undefined;
}

function argsFieldTable(
  node: ts.Node,
  field: string,
  ctx: TableContext,
): string | undefined {
  const config = ownerOf(node, ctx.registered)?.arguments[0];
  if (!config || !ts.isObjectLiteralExpression(config)) return undefined;
  const args = argsObjectOf(propertyOf(config, 'args'), ctx);
  const validator = args ? propertyOf(args, field) : undefined;
  return validator ? idTableOfValidator(validator) : undefined;
}

const isHandlerArgs = (parameter: ts.ParameterDeclaration, ctx: TableContext): boolean =>
  ts.isFunctionLike(parameter.parent) &&
  parameter.parent.parameters.indexOf(parameter) === 1 &&
  ownerOf(parameter, ctx.registered) !== undefined;

function bindingTable(element: ts.BindingElement, ctx: TableContext): string | undefined {
  const parameter = element.parent.parent;
  if (!ts.isParameter(parameter) || !isHandlerArgs(parameter, ctx)) return undefined;
  const field = propertyNameOf(element.propertyName ?? element.name);
  return field === undefined ? undefined : argsFieldTable(element, field, ctx);
}

export function tableOfDbCall(
  call: ts.CallExpression,
  operation: string,
  ctx: TableContext,
  depth: number,
): string | undefined {
  const literal = stringValue(call.arguments[0]);
  if (operation === 'insert' || operation === 'query' || literal !== undefined)
    return literal;
  const id = call.arguments[0];
  return id ? tableOfId(id, ctx, depth + 1) : undefined;
}

function listOfItem(declaration: ts.Declaration): ts.Expression | undefined {
  if (ts.isVariableDeclaration(declaration)) {
    const loop = declaration.parent.parent;
    return ts.isForOfStatement(loop) ? loop.expression : undefined;
  }
  if (!ts.isParameter(declaration)) return undefined;
  const fn = declaration.parent;
  const call = fn.parent;
  if (!ts.isCallExpression(call) || call.arguments[0] !== fn) return undefined;
  const callee = call.expression;
  const isCallback =
    ts.isPropertyAccessExpression(callee) && ARRAY_CALLBACKS.has(callee.name.text);
  return isCallback ? callee.expression : undefined;
}

function tableOfIdDeclaration(
  declaration: ts.Declaration,
  ctx: TableContext,
  depth: number,
) {
  if (ts.isBindingElement(declaration)) return bindingTable(declaration, ctx);
  if (ts.isVariableDeclaration(declaration) && declaration.initializer) {
    return tableOfId(declaration.initializer, ctx, depth + 1);
  }
  const list = listOfItem(declaration);
  return list ? tableOfId(list, ctx, depth + 1) : undefined;
}

/** Lists made of ids: `[...ids]`, `[id]` and `new Set(ids)`. */
function tableOfIdList(node: ts.Expression, ctx: TableContext, depth: number) {
  if (ts.isSpreadElement(node)) return tableOfId(node.expression, ctx, depth + 1);
  const first = ts.isNewExpression(node)
    ? node.arguments?.[0]
    : ts.isArrayLiteralExpression(node)
      ? node.elements[0]
      : undefined;
  return first ? tableOfId(first, ctx, depth + 1) : undefined;
}

function tableOfIdProperty(
  access: ts.PropertyAccessExpression,
  ctx: TableContext,
  depth: number,
): string | undefined {
  const field = access.name.text;
  if (field === '_id') return tableOfDoc(access.expression, ctx, depth + 1);
  const receiver = unwrap(access.expression);
  const parameter = ts.isIdentifier(receiver)
    ? declarationsOf(ctx, receiver)[0]
    : undefined;
  if (parameter && ts.isParameter(parameter) && isHandlerArgs(parameter, ctx)) {
    return argsFieldTable(access, field, ctx);
  }
  const table = tableOfDoc(receiver, ctx, depth + 1);
  return table === undefined ? undefined : ctx.schema.get(table)?.get(field);
}

function branchesOf(node: ts.Expression): ts.Expression[] {
  if (ts.isConditionalExpression(node)) return [node.whenTrue, node.whenFalse];
  return ts.isBinaryExpression(node) ? [node.left, node.right] : [];
}

function tableOfIdCall(node: ts.CallExpression, ctx: TableContext, depth: number) {
  const db = dbCallOf(node);
  if (db?.operation === 'insert') return tableOfDbCall(node, 'insert', ctx, depth);
  return db?.operation === ID_OPERATION ? stringValue(node.arguments[0]) : undefined;
}

function tableOfIdStructure(node: ts.Expression, ctx: TableContext, depth: number) {
  if (ts.isPropertyAccessExpression(node)) return tableOfIdProperty(node, ctx, depth);
  if (ts.isCallExpression(node)) return tableOfIdCall(node, ctx, depth);
  const listed = tableOfIdList(node, ctx, depth);
  if (listed !== undefined) return listed;
  for (const branch of branchesOf(node)) {
    const table = tableOfId(branch, ctx, depth + 1);
    if (table !== undefined) return table;
  }
  if (!ts.isIdentifier(node)) return undefined;
  for (const declaration of declarationsOf(ctx, node)) {
    const table = tableOfIdDeclaration(declaration, ctx, depth);
    if (table !== undefined) return table;
  }
  return undefined;
}

export function tableOfId(
  expression: ts.Expression,
  ctx: TableContext,
  depth = 0,
): string | undefined {
  if (depth > MAX_DEPTH) return undefined;
  const node = unwrap(expression);
  return (
    tableOfIdStructure(node, ctx, depth) ?? tableOfIdType(declaredTypeOf(node, ctx), ctx)
  );
}

function tableOfItem(declaration: ts.Declaration, ctx: TableContext, depth: number) {
  if (ts.isVariableDeclaration(declaration)) {
    const loop = declaration.parent.parent;
    return ts.isForOfStatement(loop)
      ? tableOfDoc(loop.expression, ctx, depth + 1)
      : undefined;
  }
  if (!ts.isParameter(declaration)) return undefined;
  const fn = declaration.parent;
  const call = fn.parent;
  if (!ts.isCallExpression(call) || call.arguments[0] !== fn) return undefined;
  const callee = call.expression;
  const isCallback =
    ts.isPropertyAccessExpression(callee) && ARRAY_CALLBACKS.has(callee.name.text);
  return isCallback ? tableOfDoc(callee.expression, ctx, depth + 1) : undefined;
}

function tableOfReturned(
  call: ts.CallExpression,
  member: string | undefined,
  ctx: TableContext,
  depth: number,
): string | undefined {
  const fn = functionOfCall(ctx.checker, call);
  for (const returned of fn ? returnedExpressions(fn) : []) {
    const target =
      member !== undefined && ts.isObjectLiteralExpression(returned)
        ? propertyOf(returned, member)
        : member === undefined
          ? returned
          : undefined;
    const table = target && tableOfDoc(target, ctx, depth + 1);
    if (table !== undefined) return table;
  }
  return undefined;
}

function tableOfBinding(element: ts.BindingElement, ctx: TableContext, depth: number) {
  const holder = element.parent.parent;
  const init = ts.isVariableDeclaration(holder) ? holder.initializer : undefined;
  const call = init && unwrap(init);
  const name = propertyNameOf(element.propertyName ?? element.name);
  if (!call || !ts.isCallExpression(call) || name === undefined) return undefined;
  return tableOfReturned(call, name, ctx, depth);
}

function tableOfDocCall(node: ts.CallExpression, ctx: TableContext, depth: number) {
  const db = dbCallOf(node);
  if (db)
    return db.operation === 'insert'
      ? undefined
      : tableOfDbCall(node, db.operation, ctx, depth);
  const callee = node.expression;
  const keeps =
    ts.isPropertyAccessExpression(callee) && KEEPS_DOCUMENTS.has(callee.name.text);
  return keeps ? tableOfDoc(callee.expression, ctx, depth + 1) : undefined;
}

function tableOfDeclaredDoc(
  declaration: ts.Declaration,
  ctx: TableContext,
  depth: number,
) {
  if (ts.isBindingElement(declaration)) return tableOfBinding(declaration, ctx, depth);
  if (ts.isVariableDeclaration(declaration) && declaration.initializer) {
    return (
      tableOfDoc(declaration.initializer, ctx, depth + 1) ??
      tableOfItem(declaration, ctx, depth)
    );
  }
  return tableOfItem(declaration, ctx, depth);
}

function tableOfDocStructure(node: ts.Expression, ctx: TableContext, depth: number) {
  if (ts.isCallExpression(node)) return tableOfDocCall(node, ctx, depth);
  if (ts.isPropertyAccessExpression(node) && node.name.text === 'page') {
    return tableOfDoc(node.expression, ctx, depth + 1);
  }
  for (const branch of branchesOf(node)) {
    const table = tableOfDoc(branch, ctx, depth + 1);
    if (table !== undefined) return table;
  }
  if (!ts.isIdentifier(node)) return undefined;
  for (const declaration of declarationsOf(ctx, node)) {
    const table = tableOfDeclaredDoc(declaration, ctx, depth);
    if (table !== undefined) return table;
  }
  return undefined;
}

export function tableOfDoc(
  expression: ts.Expression,
  ctx: TableContext,
  depth = 0,
): string | undefined {
  if (depth > MAX_DEPTH) return undefined;
  const node = unwrap(expression);
  return (
    tableOfDocStructure(node, ctx, depth) ??
    tableOfDocType(declaredTypeOf(node, ctx), ctx)
  );
}
