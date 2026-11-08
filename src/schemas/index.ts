/**
 * Schemas for the trust boundaries (ADR 0006). Only adapters import this folder.
 * Domain code and the UI trust their types and never validate.
 */

export { parseWith, type ParseError } from './parse';
export { parseProject, parseProjectJson } from './project';
export { parseRunRecord, parseRunSummary } from './run-record';
export { parseCollapsedSections } from './preferences';
export { traceEventSchema, valueSnapshotSchema } from './trace';
