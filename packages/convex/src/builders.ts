/**
 * Finds which identifiers are Convex function builders. The type checker follows imports,
 * re-exports and custom builders across modules, for example `customMutation(mutation, ...)`.
 */

import ts from 'typescript';
import type { FunctionNode } from '@codeblocks/core/schema';
import {
  importedFrom,
  returnedExpressions,
  stepAlias,
  symbolOf,
  unwrap,
} from './ts-helpers';

export interface Builder {
  functionKind: FunctionNode['functionKind'];
  visibility: FunctionNode['visibility'];
}

const BUILDERS: Readonly<Record<string, Builder>> = {
  query: { functionKind: 'query', visibility: 'public' },
  queryGeneric: { functionKind: 'query', visibility: 'public' },
  mutation: { functionKind: 'mutation', visibility: 'public' },
  mutationGeneric: { functionKind: 'mutation', visibility: 'public' },
  action: { functionKind: 'action', visibility: 'public' },
  actionGeneric: { functionKind: 'action', visibility: 'public' },
  httpAction: { functionKind: 'http', visibility: 'public' },
  httpActionGeneric: { functionKind: 'http', visibility: 'public' },
  internalQuery: { functionKind: 'query', visibility: 'internal' },
  internalQueryGeneric: { functionKind: 'query', visibility: 'internal' },
  internalMutation: { functionKind: 'mutation', visibility: 'internal' },
  internalMutationGeneric: { functionKind: 'mutation', visibility: 'internal' },
  internalAction: { functionKind: 'action', visibility: 'internal' },
  internalActionGeneric: { functionKind: 'action', visibility: 'internal' },
};

const SERVER_MODULE = /(^|\/)(_generated\/server|convex\/server)(\.js)?$/;
const MAX_DEPTH = 8;

export interface BuilderResolver {
  builderOf(callee: ts.Expression): Builder | undefined;
}

export function createBuilderResolver(checker: ts.TypeChecker): BuilderResolver {
  const cache = new Map<ts.Symbol, Builder | undefined>();

  function fromImport(declaration: ts.Declaration): Builder | undefined {
    const imported = importedFrom(declaration);
    if (!imported || !SERVER_MODULE.test(imported.specifier)) return undefined;
    return BUILDERS[imported.name];
  }

  /**
   * A wrapper builder is a call that takes a builder, for example `customQuery(query, ...)`
   * or `wrap(customMutation(rawMutation, ...))`. The first argument carries the builder.
   */
  function ofExpression(expression: ts.Expression, depth: number): Builder | undefined {
    const node = unwrap(expression);
    if (ts.isIdentifier(node)) return ofSymbol(symbolOf(checker, node), depth + 1);
    if (!ts.isCallExpression(node)) return undefined;
    const first = node.arguments[0];
    return (
      ofExpression(node.expression, depth + 1) ??
      (first && ofExpression(first, depth + 1))
    );
  }

  function fromDeclaration(
    declaration: ts.Declaration,
    depth: number,
  ): Builder | undefined {
    if (ts.isVariableDeclaration(declaration) && declaration.initializer) {
      return ofExpression(declaration.initializer, depth);
    }
    if (!ts.isFunctionDeclaration(declaration)) return undefined;
    return returnedExpressions(declaration)
      .map((returned) => ofExpression(returned, depth + 1))
      .find(Boolean);
  }

  function ofSymbol(symbol: ts.Symbol | undefined, depth: number): Builder | undefined {
    if (!symbol || depth > MAX_DEPTH) return undefined;
    if (cache.has(symbol)) return cache.get(symbol);
    cache.set(symbol, undefined);
    const declaration = symbol.declarations?.[0];
    let found =
      declaration && (fromImport(declaration) ?? fromDeclaration(declaration, depth));
    if (!found) {
      const next = stepAlias(checker, symbol);
      if (next && next !== symbol) found = ofSymbol(next, depth + 1);
    }
    cache.set(symbol, found);
    return found;
  }

  return {
    builderOf(callee) {
      const target = ts.isIdentifier(callee) ? callee : undefined;
      return target ? ofSymbol(symbolOf(checker, target), 0) : undefined;
    },
  };
}
