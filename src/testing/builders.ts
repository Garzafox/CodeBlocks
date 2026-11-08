/**
 * Small builders for test data. Fakes and tests share them.
 */

import type { Project, RunRecord } from '../modeling';

export function stubProject(): Project {
  return {
    name: 'stub',
    entryDefId: 'def_main',
    definitions: {
      def_main: {
        id: 'def_main',
        kind: 'graph',
        name: 'main',
        origin: 'user',
        body: { nodes: [], edges: [] },
      },
    },
  };
}

export function makeRun(id: string, startedAt: number, pinned = false): RunRecord {
  return {
    id,
    startedAt,
    durationMs: 7,
    status: 'ok',
    result: { preview: '42', value: 42 },
    events: [
      {
        type: 'node-start',
        seq: 0,
        t: 0,
        callPath: [],
        defId: 'def_main',
        nodeId: 'n_1',
      },
      { type: 'node-end', seq: 1, t: 1, callPath: [], defId: 'def_main', nodeId: 'n_1' },
    ],
    truncated: false,
    pinned,
    projectSnapshot: stubProject(),
    generatedFiles: [{ path: 'main.ts', content: '// generated\n' }],
    spans: { edgeSpans: {}, nodeSpans: {}, outPortPositions: {}, callPositions: {} },
  };
}
