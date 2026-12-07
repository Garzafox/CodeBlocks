/**
 * Shared helpers for the boundary schemas (ADR 0006).
 * A parse function returns a `Result`. It never throws.
 */

import * as v from 'valibot';
import { err, ok, type Result } from './result';
import { SCHEMA_VERSION } from './version';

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

export function parseWith<T>(
  schema: v.GenericSchema<unknown, T>,
  input: unknown,
): Result<T, ParseError> {
  const parsed = v.safeParse(schema, input);
  if (parsed.success) return ok(parsed.output);
  return err({ message: describeIssue(parsed.issues[0]) });
}

function versionOf(input: unknown): unknown {
  if (typeof input !== 'object' || input === null) return undefined;
  return (input as { schemaVersion?: unknown }).schemaVersion;
}

/**
 * A document with another `schemaVersion` is an error that asks the user to run Codemap again.
 */
export function parseDocument<T>(
  schema: v.GenericSchema<unknown, T>,
  text: string,
): Result<T, ParseError> {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return err({ message: 'The text is not valid JSON.' });
  }
  const version = versionOf(json);
  if (version !== undefined && version !== SCHEMA_VERSION) {
    return err({
      message: `The document has schemaVersion ${String(version)}, but this Codemap reads ${SCHEMA_VERSION}. Run Codemap again.`,
    });
  }
  return parseWith(schema, json);
}
