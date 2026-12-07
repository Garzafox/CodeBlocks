import ts from 'typescript';
import type { BuilderResolver } from './builders';
import type { FunctionDeclaration } from './functions';
import { propertyOf, stringValue } from './ts-helpers';

export interface HttpRoute {
  node: ts.CallExpression;
  inline?: Omit<FunctionDeclaration, 'declaration'>;
  handler?: ts.Identifier;
}

function routeSpec(node: ts.Node): ts.ObjectLiteralExpression | undefined {
  if (!ts.isCallExpression(node) || !ts.isPropertyAccessExpression(node.expression)) {
    return undefined;
  }
  if (node.expression.name.text !== 'route') return undefined;
  const spec = node.arguments[0];
  return spec && ts.isObjectLiteralExpression(spec) ? spec : undefined;
}

function routeOf(
  node: ts.CallExpression,
  spec: ts.ObjectLiteralExpression,
  resolver: BuilderResolver,
): HttpRoute | undefined {
  const handler = propertyOf(spec, 'handler');
  if (!handler) return undefined;
  if (ts.isIdentifier(handler)) return { node, handler };
  if (!ts.isCallExpression(handler)) return undefined;
  const builder = resolver.builderOf(handler.expression);
  if (builder?.functionKind !== 'http') return undefined;
  const path =
    stringValue(propertyOf(spec, 'path')) ??
    stringValue(propertyOf(spec, 'pathPrefix')) ??
    '';
  const method = stringValue(propertyOf(spec, 'method')) ?? 'GET';
  return { node, inline: { ...builder, name: `${method} ${path}`, call: handler } };
}

export function findHttpRoutes(
  sf: ts.SourceFile,
  resolver: BuilderResolver,
): HttpRoute[] {
  const found: HttpRoute[] = [];
  const visit = (node: ts.Node): void => {
    const spec = routeSpec(node);
    const route =
      spec && ts.isCallExpression(node) ? routeOf(node, spec, resolver) : undefined;
    if (route) found.push(route);
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return found;
}
