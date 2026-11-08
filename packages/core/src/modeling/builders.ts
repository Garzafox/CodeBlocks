/**
 * Small helpers to build graph data by hand (seed project and examples).
 */

import type { GraphEdge } from './types';

/** An edge from `from` (an `out` style port) to `to`. */
export const edge = (
  id: string,
  from: [node: string, port: string],
  to: [node: string, port: string],
): GraphEdge => ({
  id,
  from: { node: from[0], port: from[1] },
  to: { node: to[0], port: to[1] },
});
