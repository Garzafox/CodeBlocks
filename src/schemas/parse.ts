/**
 * Shared helpers for the boundary schemas.
 * A parse function returns a `Result`. It never throws.
 */

import * as v from 'valibot';
import { err, ok, type Result } from '../modeling';

/** The reason why an input does not match its schema. */
export interface ParseError {
  /** One short sentence. It names the first wrong field. */
  message: string;
}

const MAX_PATH_PARTS = 6;

function describeIssue(issue: v.BaseIssue<unknown>): string {
  const path = (issue.path ?? [])
    .slice(0, MAX_PATH_PARTS)
    .map((part) => String(part.key))
    .join('.');
  return path ? `${issue.message} (at ${path})` : issue.message;
}

/** A record of string keys. An array is not a record. */
export function plainRecord<T>(value: v.GenericSchema<unknown, T>) {
  return v.pipe(
    v.custom<unknown>(
      (input) => !Array.isArray(input),
      'Expected an object, not a list.',
    ),
    v.record(v.string(), value),
  );
}

/** Checks `input` with `schema`. Unknown keys leave the value. */
export function parseWith<T>(
  schema: v.GenericSchema<unknown, T>,
  input: unknown,
): Result<T, ParseError> {
  const parsed = v.safeParse(schema, input);
  if (parsed.success) return ok(parsed.output);
  return err({ message: describeIssue(parsed.issues[0]) });
}
