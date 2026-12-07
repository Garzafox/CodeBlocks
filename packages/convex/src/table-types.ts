import ts from 'typescript';
import { MAX_DEPTH, type TableContext } from './table-context';
import { symbolOf } from './ts-helpers';

/** Types that hold another type, so the table is in their first type argument. */
const WRAPPERS = new Set([
  'Promise',
  'Array',
  'ReadonlyArray',
  'Set',
  'ReadonlySet',
  'Iterable',
  'Awaited',
  'NonNullable',
]);

const typeName = (name: ts.EntityName): string =>
  ts.isIdentifier(name) ? name.text : name.right.text;

function literalOf(type: ts.TypeNode | undefined): string | undefined {
  if (!type || !ts.isLiteralTypeNode(type)) return undefined;
  return ts.isStringLiteralLike(type.literal) ? type.literal.text : undefined;
}

function tableOfReference(
  type: ts.TypeReferenceNode,
  names: readonly string[],
  ctx: TableContext,
  depth: number,
): string | undefined {
  const name = typeName(type.typeName);
  const argument = type.typeArguments?.[0];
  if (names.includes(name)) return literalOf(argument);
  if (WRAPPERS.has(name)) return tableOfType(argument, names, ctx, depth + 1);
  const alias = symbolOf(ctx.checker, type.typeName)?.declarations?.[0];
  return alias && ts.isTypeAliasDeclaration(alias)
    ? tableOfType(alias.type, names, ctx, depth + 1)
    : undefined;
}

export function tableOfType(
  type: ts.TypeNode | undefined,
  names: readonly string[],
  ctx: TableContext,
  depth = 0,
): string | undefined {
  if (!type || depth > MAX_DEPTH) return undefined;
  if (ts.isUnionTypeNode(type)) {
    return type.types
      .map((member) => tableOfType(member, names, ctx, depth + 1))
      .find(Boolean);
  }
  if (ts.isParenthesizedTypeNode(type) || ts.isTypeOperatorNode(type)) {
    return tableOfType(type.type, names, ctx, depth + 1);
  }
  if (ts.isArrayTypeNode(type))
    return tableOfType(type.elementType, names, ctx, depth + 1);
  return ts.isTypeReferenceNode(type)
    ? tableOfReference(type, names, ctx, depth)
    : undefined;
}

export const tableOfIdType = (type: ts.TypeNode | undefined, ctx: TableContext) =>
  tableOfType(type, ['Id', 'GenericId'], ctx);

export const tableOfDocType = (type: ts.TypeNode | undefined, ctx: TableContext) =>
  tableOfType(type, ['Doc'], ctx);
