/**
 * Schemas of a stored run: the full record, and the part that the list reads.
 */

import * as v from 'valibot';
import type { Result, RunRecord, RunSummary } from '../modeling';
import { ok, summarizeRun } from '../modeling';
import { parseWith, type ParseError } from './parse';
import { projectSchema } from './project';
import { traceEventSchema, valueSnapshotSchema } from './trace';

const runStatus = v.picklist(['ok', 'error', 'cancelled', 'timeout']);
const span = { path: v.string(), start: v.number(), length: v.number() };

const spanMapSchema = v.object({
  edgeSpans: v.record(v.string(), v.object(span)),
  nodeSpans: v.record(v.string(), v.object({ ...span, line: v.number() })),
  outPortPositions: v.record(v.string(), v.object({ path: v.string(), pos: v.number() })),
  callPositions: v.record(v.string(), v.object({ path: v.string(), pos: v.number() })),
});

const runRecordSchema: v.GenericSchema<unknown, RunRecord> = v.object({
  id: v.string(),
  startedAt: v.number(),
  durationMs: v.number(),
  status: runStatus,
  result: v.optional(valueSnapshotSchema),
  error: v.optional(v.string()),
  events: v.array(traceEventSchema),
  truncated: v.boolean(),
  pinned: v.boolean(),
  projectSnapshot: projectSchema,
  generatedFiles: v.array(v.object({ path: v.string(), content: v.string() })),
  spans: spanMapSchema,
});

/** The fields that the list needs. The list does not check the events one by one. */
const runListEntrySchema = v.object({
  id: v.string(),
  startedAt: v.number(),
  durationMs: v.number(),
  status: runStatus,
  result: v.optional(v.object({ preview: v.string() })),
  error: v.optional(v.string()),
  pinned: v.boolean(),
  events: v.array(v.unknown()),
});

/** Checks a record that IndexedDB gave back. */
export function parseRunRecord(input: unknown): Result<RunRecord, ParseError> {
  return parseWith(runRecordSchema, input);
}

/** The summary of a stored record, or an error when the record is damaged. */
export function parseRunSummary(input: unknown): Result<RunSummary, ParseError> {
  const entry = parseWith(runListEntrySchema, input);
  return entry.ok ? ok(summarizeRun(entry.value)) : entry;
}
