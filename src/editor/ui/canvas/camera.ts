export interface FocusOptions {
  duration?: number;
  padding?: number;
  tight?: boolean;
}

export interface Camera {
  focusNode(nodeId: string, opts?: FocusOptions): Promise<void>;
  fitAll(opts?: FocusOptions): Promise<void>;
}

let camera: Camera | null = null;

export function registerCamera(c: Camera | null): void {
  camera = c;
}

export function getCamera(): Camera | null {
  return camera;
}
