/**
 * Schemas of the user preferences in `localStorage`.
 */

import * as v from 'valibot';
import type { Result } from '../modeling';
import { parseWith, plainRecord, type ParseError } from './parse';

const collapsedSectionsSchema = plainRecord(v.boolean());

/** The palette sections that the user collapsed: a record from title to `true` or `false`. */
export function parseCollapsedSections(
  input: unknown,
): Result<Record<string, boolean>, ParseError> {
  return parseWith(collapsedSectionsSchema, input);
}
