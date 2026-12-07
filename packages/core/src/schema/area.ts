/**
 * The area config and the area map (ADR 0009, sections 5 and 6).
 */

import * as v from 'valibot';
import { parseDocument, type ParseError } from './parse';
import type { Result } from './result';
import { SCHEMA_VERSION } from './version';

export const isAreaName = (name: string): boolean =>
  name.split('/').every((segment) => segment.length > 0);

const areaName = v.pipe(
  v.string(),
  v.check(isAreaName, 'An area name has non-empty segments, separated by "/".'),
);

/** The config rejects unknown keys, so a misspelled key does not pass without a message. */
export const areaConfigSchema = v.strictObject({
  schemaVersion: v.literal(SCHEMA_VERSION),
  areas: v.array(
    v.strictObject({
      glob: v.pipe(v.string(), v.minLength(1)),
      area: areaName,
    }),
  ),
});

export const areaMapSchema = v.object({
  schemaVersion: v.literal(SCHEMA_VERSION),
  kind: v.literal('area-map'),
  /** Sorted by path. */
  modules: v.array(v.object({ path: v.string(), area: areaName })),
});

export type AreaConfig = v.InferOutput<typeof areaConfigSchema>;
export type AreaMap = v.InferOutput<typeof areaMapSchema>;

export function parseAreaConfig(text: string): Result<AreaConfig, ParseError> {
  return parseDocument(areaConfigSchema, text);
}

export function parseAreaMap(text: string): Result<AreaMap, ParseError> {
  return parseDocument(areaMapSchema, text);
}
