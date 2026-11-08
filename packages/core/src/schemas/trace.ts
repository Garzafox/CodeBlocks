/**
 * Schemas of the trace: value snapshots and trace events.
 * The Worker sends them, and the run history stores them.
 */

import * as v from 'valibot';
import type { TraceEvent, ValueSnapshot } from '../modeling';

export const valueSnapshotSchema: v.GenericSchema<unknown, ValueSnapshot> = v.object({
  preview: v.string(),
  value: v.unknown(),
  truncated: v.optional(v.boolean()),
});

const stamp = { seq: v.number(), t: v.number() };
const location = { callPath: v.array(v.string()), defId: v.string(), nodeId: v.string() };
const caller = {
  callPath: v.array(v.string()),
  callerNodeId: v.string(),
  callerDefId: v.string(),
  defId: v.string(),
};

export const traceEventSchema: v.GenericSchema<unknown, TraceEvent> = v.variant('type', [
  v.object({ type: v.literal('node-start'), ...stamp, ...location }),
  v.object({ type: v.literal('node-end'), ...stamp, ...location }),
  v.object({
    type: v.literal('port-value'),
    ...stamp,
    ...location,
    portId: v.string(),
    snapshot: valueSnapshotSchema,
  }),
  v.object({ type: v.literal('call-enter'), ...stamp, ...caller }),
  v.object({ type: v.literal('call-exit'), ...stamp, ...caller }),
  v.object({
    type: v.literal('log'),
    ...stamp,
    level: v.picklist(['log', 'warn', 'error']),
    parts: v.array(valueSnapshotSchema),
  }),
  v.object({
    type: v.literal('error'),
    ...stamp,
    message: v.string(),
    defId: v.optional(v.string()),
    nodeId: v.optional(v.string()),
  }),
]);
