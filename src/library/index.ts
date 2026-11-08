/**
 * Built-in library of node definitions — the everyday vocabulary of the tool.
 *
 * Every entry is a CodeDefinition with a STABLE id of the form `lib.<name>`.
 * The exported function's name must equal `name`; parameters become input
 * ports and the return value is the `out` port. Generics are encouraged —
 * the embedded TS compiler infers concrete types per call site.
 *
 * Conventions:
 *  - `isEffect` marks the effect family (I/O); `isAsync` marks async fns.
 *  - `lazyPorts` lists thunk parameters (`() => T`) that are connected as plain
 *    values; codegen wraps the incoming subtree so only the taken branch of
 *    a conditional runs.
 *  - Keep bodies dependency-free, standalone TS.
 */

import type { CodeDefinition } from '../modeling';
import { math, mathExtended } from './math';
import { logic, logicExtended } from './logic';
import { higherOrder, higherOrderExtended } from './higher-order';
import { effects, effectsExtended } from './effects';
import { comparison } from './comparison';
import { strings } from './strings';
import { arrays } from './arrays';
import { objects } from './objects';

export const libraryDefinitions: CodeDefinition[] = [
  ...math,
  ...logic,
  ...higherOrder,
  ...effects,
  ...mathExtended,
  ...comparison,
  ...logicExtended,
  ...strings,
  ...arrays,
  ...higherOrderExtended,
  ...objects,
  ...effectsExtended,
];

export const libraryById: ReadonlyMap<string, CodeDefinition> = new Map(
  libraryDefinitions.map((d) => [d.id, d]),
);
