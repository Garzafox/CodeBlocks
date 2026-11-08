/**
 * App actions. The orchestrator registers them. The UI calls them through here.
 */

import type { NodeId, PortId } from '@codeblocks/core/modeling';

export interface AppActions {
  run(): Promise<void>;
  cancelRun(): void;
  exportZip(): Promise<void>;
  startReplay(runId: string): Promise<void>;
  stopReplay(): void;
  setRunPinned(runId: string, pinned: boolean): Promise<void>;
  deleteRun(runId: string): Promise<void>;
  /** Live edge validation used by the canvas while dragging a connection. */
  canConnect(
    from: { node: NodeId; port: PortId },
    to: { node: NodeId; port: PortId },
  ): boolean;
  /** The collapsed sections of the palette, saved in the user preferences. */
  loadPaletteCollapsed(): Record<string, boolean>;
  savePaletteCollapsed(collapsed: Record<string, boolean>): void;
}

let registered: AppActions | null = null;
export function registerActions(a: AppActions): void {
  registered = a;
}
export function getActions(): AppActions {
  if (!registered) throw new Error('AppActions not registered yet');
  return registered;
}
