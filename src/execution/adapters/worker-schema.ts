/**
 * Schema of the messages from the Worker. The Worker runs code of the user,
 * so the main thread does not trust its messages (ADR 0007).
 */

import * as v from 'valibot';
import type { Result } from '../../modeling';
import {
  parseWith,
  traceEventSchema,
  valueSnapshotSchema,
  type ParseError,
} from '../../schemas';
import type { WorkerMessage } from './worker-protocol';

const workerMessageSchema: v.GenericSchema<unknown, WorkerMessage> = v.variant('type', [
  v.object({
    type: v.literal('events'),
    events: v.array(traceEventSchema),
    truncated: v.boolean(),
  }),
  v.object({
    type: v.literal('done'),
    result: valueSnapshotSchema,
    durationMs: v.number(),
    truncated: v.boolean(),
  }),
  v.object({
    type: v.literal('error'),
    error: v.string(),
    durationMs: v.number(),
    truncated: v.boolean(),
  }),
]);

export function parseWorkerMessage(input: unknown): Result<WorkerMessage, ParseError> {
  return parseWith(workerMessageSchema, input);
}
