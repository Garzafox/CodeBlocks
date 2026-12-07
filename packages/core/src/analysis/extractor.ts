/**
 * The extractor interface (ADR 0009, section 2). An extractor reads the code of one
 * framework into nodes and edges. The Convex and TanStack extractors implement it (#20).
 *
 * The interface is generic over the program type. The scanner defines this type,
 * so the core does not import the compiler.
 */

import type { SnapshotEdge, SnapshotNode } from '../schema';

export interface ExtractInput<Program> {
  program: Program;
  sources: ReadonlyMap<string, string>;
}

export interface ExtractOutput {
  nodes: SnapshotNode[];
  edges: SnapshotEdge[];
}

export interface Extractor<Program> {
  readonly name: string;
  extract(input: ExtractInput<Program>): ExtractOutput;
}
