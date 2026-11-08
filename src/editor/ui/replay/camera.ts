/**
 * Camera facade — the seam between the canvas (which owns the xyflow
 * viewport) and the replay controller (which drives zoom-into-subgraph
 * animations). FlowCanvas registers an implementation on mount; the replay
 * controller (and anything else) animates through it.
 */

import type { NodeId } from '@codeblocks/core/modeling';

export interface FocusOptions {
  /** Animation duration in ms (default: var(--dur-zoom) ≈ 650). */
  duration?: number;
  /** Extra padding around the target as a fraction (default 0.35). */
  padding?: number;
  /** Zoom all the way onto the node (drill-in feel) vs. gentle focus. */
  tight?: boolean;
}

export interface ReplayCamera {
  /** Animate the viewport to frame one node. Resolves when the move ends. */
  focusNode(nodeId: NodeId, opts?: FocusOptions): Promise<void>;
  /** Animate to fit the whole current graph. Resolves when the move ends. */
  fitAll(opts?: FocusOptions): Promise<void>;
}

let camera: ReplayCamera | null = null;

export function registerCamera(c: ReplayCamera | null): void {
  camera = c;
}

export function getCamera(): ReplayCamera | null {
  return camera;
}
