/**
 * The Convex extractor (ADR 0009). It reads the functions, the references between them,
 * and the table reads and writes of a Convex code base into nodes and edges.
 */

import ts from 'typescript';
import type { Extractor, ExtractInput, ExtractOutput } from '@codeblocks/core/analysis';
import {
  functionId,
  moduleId,
  tableId,
  type SnapshotEdge,
  type SnapshotNode,
} from '@codeblocks/core/schema';
import { createBuilderResolver } from './builders';
import { convexModuleOf, nearestRoot } from './convex-paths';
import { ID_OPERATION, READ_OPERATIONS, dbCallOf } from './db-calls';
import { findFunctions, type FunctionDeclaration } from './functions';
import { findHttpRoutes, type HttpRoute } from './http-routes';
import { findApiReferences } from './references';
import { readSchemaTables, type TableFields } from './schema-tables';
import { ownerOf, type TableContext } from './table-context';
import { tableOfDbCall } from './table-resolver';
import { aliasChain, lineAndText } from './ts-helpers';

export interface UnresolvedItem {
  path: string;
  text: string;
}

export interface ConvexAnalysis extends ExtractOutput {
  /** The `api.*` and `internal.*` references that match no Convex function. */
  unresolvedReferences: UnresolvedItem[];
  /** The `ctx.db` calls where the table is not known. */
  unresolvedTables: UnresolvedItem[];
}

interface Registry {
  nodes: Map<string, SnapshotNode>;
  edges: SnapshotEdge[];
  owners: Map<ts.Node, string>;
  declarations: Map<ts.Node, string>;
  /** Function id by the key `<convex folder><module>#<name>`. */
  byKey: Map<string, string>;
  roots: Set<string>;
  /** The Convex modules that have a function, as `<convex folder><module>`. */
  modules: Set<string>;
  schema: Map<string, Map<string, string>>;
  unresolvedReferences: UnresolvedItem[];
  unresolvedTables: UnresolvedItem[];
}

function register(
  registry: Registry,
  path: string,
  declaration: FunctionDeclaration,
): void {
  const where = convexModuleOf(path);
  if (!where) return;
  const id = functionId(path, declaration.name);
  registry.nodes.set(id, {
    id,
    kind: 'function',
    module: path,
    name: declaration.name,
    functionKind: declaration.functionKind,
    visibility: declaration.visibility,
  });
  registry.owners.set(declaration.call, id);
  registry.declarations.set(declaration.declaration, id);
  registry.byKey.set(`${where.root}${where.name}#${declaration.name}`, id);
  registry.roots.add(where.root);
  registry.modules.add(`${where.root}${where.name}`);
}

function sourceOf(program: ts.Program, path: string): ts.SourceFile | undefined {
  return program.getSourceFile(path) ?? program.getSourceFile(`/${path}`);
}

function collectFunctions(
  files: readonly [string, ts.SourceFile][],
  program: ts.Program,
  registry: Registry,
): void {
  const resolver = createBuilderResolver(program.getTypeChecker());
  for (const [path, sf] of files) {
    if (!convexModuleOf(path)) continue;
    for (const declaration of findFunctions(sf, resolver))
      register(registry, path, declaration);
    for (const [name, fields] of readSchemaTables(sf)) registry.schema.set(name, fields);
    for (const route of findHttpRoutes(sf, resolver)) {
      if (route.inline)
        register(registry, path, { ...route.inline, declaration: route.node });
    }
  }
}

function resolveReference(
  registry: Registry,
  fromPath: string,
  segments: readonly string[],
): string | undefined {
  if (segments.length < 2) return undefined;
  const name = segments[segments.length - 1];
  const module = segments.slice(0, -1).join('/');
  const matches = [...registry.roots].filter((root) =>
    registry.byKey.has(`${root}${module}#${name}`),
  );
  const root = nearestRoot(matches, fromPath);
  return root === undefined ? undefined : registry.byKey.get(`${root}${module}#${name}`);
}

/** A reference to a whole module, for example `internal.people.betterAuth` as a map of functions. */
function isModuleReference(
  registry: Registry,
  fromPath: string,
  segments: readonly string[],
): boolean {
  const name = segments.join('/');
  const matches = [...registry.roots].filter((root) =>
    registry.modules.has(`${root}${name}`),
  );
  return nearestRoot(matches, fromPath) !== undefined;
}

function sourceId(registry: Registry, node: ts.Node, path: string): string {
  const owner = ownerOf(node, registry.owners);
  return (owner && registry.owners.get(owner)) ?? moduleId(path);
}

function collectReferences(
  files: readonly [string, ts.SourceFile][],
  checker: ts.TypeChecker,
  registry: Registry,
): void {
  for (const [path, sf] of files) {
    for (const reference of findApiReferences(sf, checker)) {
      const to = resolveReference(registry, path, reference.segments);
      const from = sourceId(registry, reference.node, path);
      if (to === undefined) {
        if (isModuleReference(registry, path, reference.segments)) continue;
        registry.unresolvedReferences.push({
          path,
          text: lineAndText(reference.node, sf),
        });
      } else if (to !== from) {
        registry.edges.push({ from, to, kind: 'call' });
      }
    }
  }
}

function collectTables(
  files: readonly [string, ts.SourceFile][],
  context: TableContext,
  registry: Registry,
): void {
  for (const [path, sf] of files) {
    if (!convexModuleOf(path)) continue;
    const visit = (node: ts.Node): void => {
      const db = dbCallOf(node);
      if (db && db.operation !== ID_OPERATION)
        addTableEdge(registry, context, { path, sf, ...db });
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }
}

function addTableEdge(
  registry: Registry,
  context: TableContext,
  item: { path: string; sf: ts.SourceFile; call: ts.CallExpression; operation: string },
): void {
  const table = tableOfDbCall(item.call, item.operation, context, 0);
  if (table === undefined) {
    registry.unresolvedTables.push({
      path: item.path,
      text: lineAndText(item.call, item.sf),
    });
    return;
  }
  const to = tableId(table);
  registry.nodes.set(to, { id: to, kind: 'table', name: table });
  const kind = READ_OPERATIONS.has(item.operation) ? 'read' : 'write';
  registry.edges.push({ from: sourceId(registry, item.call, item.path), to, kind });
}

function handlerId(
  checker: ts.TypeChecker,
  registry: Registry,
  route: HttpRoute,
): string | undefined {
  if (route.inline) return registry.owners.get(route.inline.call);
  const symbol = route.handler && checker.getSymbolAtLocation(route.handler);
  if (!symbol) return undefined;
  for (const step of aliasChain(checker, symbol)) {
    const id = step.declarations?.map((d) => registry.declarations.get(d)).find(Boolean);
    if (id !== undefined) return id;
  }
  return undefined;
}

function addHandlerEdges(
  files: readonly [string, ts.SourceFile][],
  checker: ts.TypeChecker,
  registry: Registry,
): void {
  const resolver = createBuilderResolver(checker);
  for (const [path, sf] of files) {
    if (!convexModuleOf(path)) continue;
    for (const route of findHttpRoutes(sf, resolver)) {
      const to = handlerId(checker, registry, route);
      if (to !== undefined)
        registry.edges.push({ from: moduleId(path), to, kind: 'call' });
    }
  }
}

export function analyzeConvex(input: ExtractInput<ts.Program>): ConvexAnalysis {
  const checker = input.program.getTypeChecker();
  const files = [...input.sources.keys()]
    .sort()
    .flatMap((path): [string, ts.SourceFile][] => {
      const sf = sourceOf(input.program, path);
      return sf ? [[path, sf]] : [];
    });
  const registry: Registry = {
    nodes: new Map(),
    edges: [],
    owners: new Map(),
    declarations: new Map(),
    byKey: new Map(),
    roots: new Set(),
    modules: new Set(),
    schema: new Map(),
    unresolvedReferences: [],
    unresolvedTables: [],
  };
  collectFunctions(files, input.program, registry);
  const schema: TableFields = registry.schema;
  for (const name of schema.keys()) {
    registry.nodes.set(tableId(name), { id: tableId(name), kind: 'table', name });
  }
  collectReferences(files, checker, registry);
  collectTables(files, { checker, schema, registered: registry.owners }, registry);
  addHandlerEdges(files, checker, registry);
  return {
    nodes: [...registry.nodes.values()],
    edges: registry.edges,
    unresolvedReferences: registry.unresolvedReferences,
    unresolvedTables: registry.unresolvedTables,
  };
}

export function createConvexExtractor(): Extractor<ts.Program> {
  return {
    name: 'convex',
    extract(input) {
      const { nodes, edges } = analyzeConvex(input);
      return { nodes, edges };
    },
  };
}
