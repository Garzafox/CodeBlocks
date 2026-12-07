/**
 * The type that the code declares for an expression: a type annotation of a variable,
 * a parameter, a property or a return type. The code reads the annotation, because the
 * program has no types of the `convex` package. The checker links each name to its declaration.
 */

import ts from 'typescript';
import { MAX_DEPTH, type TableContext } from './table-context';
import { functionOfCall, propertyNameOf, symbolOf, unwrap } from './ts-helpers';

const ARRAY_CALLBACKS = new Set([
  'map',
  'filter',
  'find',
  'forEach',
  'some',
  'every',
  'flatMap',
]);

function member(
  members: readonly ts.TypeElement[],
  name: string,
): ts.TypeNode | undefined {
  const found = members.find((item) => item.name && propertyNameOf(item.name) === name);
  return found && ts.isPropertySignature(found) ? found.type : undefined;
}

function memberOfReference(
  type: ts.TypeReferenceNode,
  name: string,
  ctx: TableContext,
  depth: number,
): ts.TypeNode | undefined {
  const wrapped = ts.isIdentifier(type.typeName) && type.typeName.text === 'Promise';
  if (wrapped) return memberOf(type.typeArguments?.[0], name, ctx, depth + 1);
  const declaration = symbolOf(ctx.checker, type.typeName)?.declarations?.[0];
  if (declaration && ts.isTypeAliasDeclaration(declaration)) {
    return memberOf(declaration.type, name, ctx, depth + 1);
  }
  return declaration && ts.isInterfaceDeclaration(declaration)
    ? member(declaration.members, name)
    : undefined;
}

function memberOf(
  type: ts.TypeNode | undefined,
  name: string,
  ctx: TableContext,
  depth: number,
): ts.TypeNode | undefined {
  if (!type || depth > MAX_DEPTH) return undefined;
  if (ts.isParenthesizedTypeNode(type)) return memberOf(type.type, name, ctx, depth + 1);
  if (ts.isIntersectionTypeNode(type) || ts.isUnionTypeNode(type)) {
    return type.types.map((part) => memberOf(part, name, ctx, depth + 1)).find(Boolean);
  }
  if (ts.isTypeLiteralNode(type)) return member(type.members, name);
  return ts.isTypeReferenceNode(type)
    ? memberOfReference(type, name, ctx, depth)
    : undefined;
}

function ofBinding(
  element: ts.BindingElement,
  ctx: TableContext,
  depth: number,
): ts.TypeNode | undefined {
  const pattern = element.parent;
  const holder = pattern.parent;
  if (!ts.isVariableDeclaration(holder) && !ts.isParameter(holder)) return undefined;
  const whole =
    holder.type ??
    (holder.initializer && declaredTypeOf(holder.initializer, ctx, depth + 1));
  if (!ts.isObjectBindingPattern(pattern)) return whole || undefined;
  const name = propertyNameOf(element.propertyName ?? element.name);
  return name === undefined
    ? undefined
    : memberOf(whole || undefined, name, ctx, depth + 1);
}

function itemSource(declaration: ts.Declaration): ts.Expression | undefined {
  if (ts.isVariableDeclaration(declaration)) {
    const loop = declaration.parent.parent;
    return ts.isForOfStatement(loop) ? loop.expression : undefined;
  }
  const fn = declaration.parent;
  const call = fn.parent;
  if (!ts.isParameter(declaration) || !ts.isCallExpression(call)) return undefined;
  const callee = call.expression;
  const isCallback =
    call.arguments[0] === fn &&
    ts.isPropertyAccessExpression(callee) &&
    ARRAY_CALLBACKS.has(callee.name.text);
  return isCallback ? callee.expression : undefined;
}

function ofVariable(
  declaration: ts.VariableDeclaration | ts.ParameterDeclaration,
  ctx: TableContext,
  depth: number,
): ts.TypeNode | undefined {
  if (declaration.type) return declaration.type;
  const source =
    itemSource(declaration) ??
    (ts.isVariableDeclaration(declaration) ? declaration.initializer : undefined);
  return source ? declaredTypeOf(source, ctx, depth + 1) : undefined;
}

function ofDeclaration(
  declaration: ts.Declaration,
  ctx: TableContext,
  depth: number,
): ts.TypeNode | undefined {
  if (ts.isBindingElement(declaration)) return ofBinding(declaration, ctx, depth);
  if (ts.isPropertySignature(declaration) || ts.isPropertyDeclaration(declaration)) {
    return declaration.type;
  }
  const isVariable = ts.isVariableDeclaration(declaration) || ts.isParameter(declaration);
  return isVariable ? ofVariable(declaration, ctx, depth) : undefined;
}

function ofProperty(
  node: ts.PropertyAccessExpression,
  ctx: TableContext,
  depth: number,
): ts.TypeNode | undefined {
  const receiver = declaredTypeOf(node.expression, ctx, depth + 1);
  const own = memberOf(receiver, node.name.text, ctx, depth);
  const declared = symbolOf(ctx.checker, node.name)?.declarations?.[0];
  return own ?? (declared && ofDeclaration(declared, ctx, depth + 1));
}

function ofIdentifier(
  node: ts.Identifier,
  ctx: TableContext,
  depth: number,
): ts.TypeNode | undefined {
  for (const declaration of symbolOf(ctx.checker, node)?.declarations ?? []) {
    const found = ofDeclaration(declaration, ctx, depth);
    if (found) return found;
  }
  return undefined;
}

export function declaredTypeOf(
  expression: ts.Expression,
  ctx: TableContext,
  depth = 0,
): ts.TypeNode | undefined {
  if (depth > MAX_DEPTH) return undefined;
  const node = unwrap(expression);
  if (ts.isCallExpression(node)) return functionOfCall(ctx.checker, node)?.type;
  if (ts.isNewExpression(node)) return node.typeArguments?.[0];
  if (ts.isPropertyAccessExpression(node)) return ofProperty(node, ctx, depth);
  return ts.isIdentifier(node) ? ofIdentifier(node, ctx, depth) : undefined;
}
