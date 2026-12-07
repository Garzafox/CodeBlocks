/**
 * The TanStack Start extractor (ADR 0009). A route node has one import edge to each module
 * that declares it. From that module, the import edges of Analysis and the call edges of the
 * Convex extractor lead to the component, the Convex function and the table.
 */

import ts from 'typescript';
import type { Extractor, ExtractInput, ExtractOutput } from '@codeblocks/core/analysis';
import {
  moduleId,
  routeId,
  type SnapshotEdge,
  type SnapshotNode,
} from '@codeblocks/core/schema';
import { routePathOf } from './route-path';
import { findRoutes } from './routes';

export function extractRoutes(input: ExtractInput<ts.Program>): ExtractOutput {
  const checker = input.program.getTypeChecker();
  const nodes = new Map<string, SnapshotNode>();
  const edges: SnapshotEdge[] = [];
  for (const path of [...input.sources.keys()].sort()) {
    const sf =
      input.program.getSourceFile(path) ?? input.program.getSourceFile(`/${path}`);
    if (!sf) continue;
    for (const route of findRoutes(sf, checker)) {
      const urlPath = route.path ?? routePathOf(path);
      if (urlPath === undefined) continue;
      const id = routeId(urlPath);
      if (!nodes.has(id))
        nodes.set(id, { id, kind: 'route', path: urlPath, module: path });
      edges.push({ from: id, to: moduleId(path), kind: 'import' });
    }
  }
  return { nodes: [...nodes.values()], edges };
}

export function createTanstackExtractor(): Extractor<ts.Program> {
  return { name: 'tanstack', extract: extractRoutes };
}
