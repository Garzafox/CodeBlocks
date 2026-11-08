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
 *  - `lazyPorts` lists thunk parameters (`() => T`) that are wired as plain
 *    values; codegen wraps the incoming subtree so only the taken branch of
 *    a conditional runs.
 *  - Keep bodies dependency-free, standalone TS.
 */

import type { CodeDefinition } from '../core/types';

const def = (partial: Omit<CodeDefinition, 'kind' | 'origin'>): CodeDefinition => ({
  kind: 'code',
  origin: 'library',
  ...partial,
});

export const libraryDefinitions: CodeDefinition[] = [
  // --- Math ---------------------------------------------------------------
  def({
    id: 'lib.add',
    name: 'add',
    category: 'Math',
    description: 'a + b',
    code: 'export function add(a: number, b: number): number {\n  return a + b;\n}\n',
  }),
  def({
    id: 'lib.subtract',
    name: 'subtract',
    category: 'Math',
    description: 'a − b',
    code: 'export function subtract(a: number, b: number): number {\n  return a - b;\n}\n',
  }),
  def({
    id: 'lib.multiply',
    name: 'multiply',
    category: 'Math',
    description: 'a × b',
    code: 'export function multiply(a: number, b: number): number {\n  return a * b;\n}\n',
  }),
  def({
    id: 'lib.divide',
    name: 'divide',
    category: 'Math',
    description: 'a ÷ b',
    code: 'export function divide(a: number, b: number): number {\n  return a / b;\n}\n',
  }),
  def({
    id: 'lib.sum',
    name: 'sum',
    category: 'Arrays',
    description: 'Sum of a number array',
    code: 'export function sum(items: number[]): number {\n  return items.reduce(function (acc, n) { return acc + n; }, 0);\n}\n',
  }),

  // --- Logic --------------------------------------------------------------
  def({
    id: 'lib.select',
    name: 'select',
    category: 'Logic',
    description: 'condition ? then : otherwise (only the taken branch runs)',
    lazyPorts: ['then', 'otherwise'],
    code: 'export function select<T>(condition: boolean, then: () => T, otherwise: () => T): T {\n  return condition ? then() : otherwise();\n}\n',
  }),
  def({
    id: 'lib.greaterThan',
    name: 'greaterThan',
    category: 'Logic',
    description: 'a > b',
    code: 'export function greaterThan(a: number, b: number): boolean {\n  return a > b;\n}\n',
  }),

  // --- Higher-order -------------------------------------------------------
  def({
    id: 'lib.map',
    name: 'map',
    category: 'Arrays',
    description: 'Transform each item with fn',
    code: 'export function map<T, U>(items: T[], fn: (item: T, index: number) => U): U[] {\n  return items.map(fn);\n}\n',
  }),
  def({
    id: 'lib.filter',
    name: 'filter',
    category: 'Arrays',
    description: 'Keep items where fn returns true',
    code: 'export function filter<T>(items: T[], fn: (item: T, index: number) => boolean): T[] {\n  return items.filter(fn);\n}\n',
  }),
  def({
    id: 'lib.reduce',
    name: 'reduce',
    category: 'Arrays',
    description: 'Fold items into one value',
    code: 'export function reduce<T, U>(items: T[], fn: (acc: U, item: T, index: number) => U, initial: U): U {\n  return items.reduce(fn, initial);\n}\n',
  }),

  // --- Effects ------------------------------------------------------------
  def({
    id: 'lib.log',
    name: 'log',
    category: 'Effects',
    description: 'Log a value to the results panel (passes the value through)',
    isEffect: true,
    code: 'export function log<T>(value: T, label?: string): T {\n  if (label !== undefined) console.log(label, value);\n  else console.log(value);\n  return value;\n}\n',
  }),
  def({
    id: 'lib.fetchJson',
    name: 'fetchJson',
    category: 'Effects',
    description: 'GET a URL and parse the JSON response',
    isEffect: true,
    isAsync: true,
    code: 'export async function fetchJson(url: string): Promise<unknown> {\n  const res = await fetch(url);\n  if (!res.ok) throw new Error("HTTP " + res.status + " for " + url);\n  return res.json();\n}\n',
  }),
  def({
    id: 'lib.delay',
    name: 'delay',
    category: 'Effects',
    description: 'Wait ms milliseconds, then pass the value through',
    isEffect: true,
    isAsync: true,
    code: 'export async function delay<T>(value: T, ms: number): Promise<T> {\n  await new Promise(function (resolve) { setTimeout(resolve, ms); });\n  return value;\n}\n',
  }),

  // --- Math (extended) ----------------------------------------------------
  def({
    id: 'lib.mod',
    name: 'mod',
    category: 'Math',
    description: 'a % b (remainder)',
    code: 'export function mod(a: number, b: number): number {\n  return a % b;\n}\n',
  }),
  def({
    id: 'lib.power',
    name: 'power',
    category: 'Math',
    description: 'a raised to the power b',
    code: 'export function power(a: number, b: number): number {\n  return a ** b;\n}\n',
  }),
  def({
    id: 'lib.abs',
    name: 'abs',
    category: 'Math',
    description: 'Absolute value',
    code: 'export function abs(value: number): number {\n  return Math.abs(value);\n}\n',
  }),
  def({
    id: 'lib.min',
    name: 'min',
    category: 'Math',
    description: 'Smaller of a and b',
    code: 'export function min(a: number, b: number): number {\n  return Math.min(a, b);\n}\n',
  }),
  def({
    id: 'lib.max',
    name: 'max',
    category: 'Math',
    description: 'Larger of a and b',
    code: 'export function max(a: number, b: number): number {\n  return Math.max(a, b);\n}\n',
  }),
  def({
    id: 'lib.round',
    name: 'round',
    category: 'Math',
    description: 'Round to the nearest integer',
    code: 'export function round(value: number): number {\n  return Math.round(value);\n}\n',
  }),
  def({
    id: 'lib.floor',
    name: 'floor',
    category: 'Math',
    description: 'Round down to an integer',
    code: 'export function floor(value: number): number {\n  return Math.floor(value);\n}\n',
  }),
  def({
    id: 'lib.ceil',
    name: 'ceil',
    category: 'Math',
    description: 'Round up to an integer',
    code: 'export function ceil(value: number): number {\n  return Math.ceil(value);\n}\n',
  }),
  def({
    id: 'lib.sqrt',
    name: 'sqrt',
    category: 'Math',
    description: 'Square root',
    code: 'export function sqrt(value: number): number {\n  return Math.sqrt(value);\n}\n',
  }),
  def({
    id: 'lib.negate',
    name: 'negate',
    category: 'Math',
    description: '−value',
    code: 'export function negate(value: number): number {\n  return -value;\n}\n',
  }),
  def({
    id: 'lib.clamp',
    name: 'clamp',
    category: 'Math',
    description: 'Clamp value into [min, max]',
    code: 'export function clamp(value: number, min: number, max: number): number {\n  return Math.min(Math.max(value, min), max);\n}\n',
  }),
  def({
    id: 'lib.random',
    name: 'random',
    category: 'Math',
    description: 'Random number in [0, 1)',
    isEffect: true,
    code: 'export function random(): number {\n  return Math.random();\n}\n',
  }),

  // --- Comparison ---------------------------------------------------------
  def({
    id: 'lib.equals',
    name: 'equals',
    category: 'Logic',
    description: 'a === b',
    code: 'export function equals<T>(a: T, b: T): boolean {\n  return a === b;\n}\n',
  }),
  def({
    id: 'lib.notEquals',
    name: 'notEquals',
    category: 'Logic',
    description: 'a !== b',
    code: 'export function notEquals<T>(a: T, b: T): boolean {\n  return a !== b;\n}\n',
  }),
  def({
    id: 'lib.lessThan',
    name: 'lessThan',
    category: 'Logic',
    description: 'a < b',
    code: 'export function lessThan(a: number, b: number): boolean {\n  return a < b;\n}\n',
  }),
  def({
    id: 'lib.lessOrEqual',
    name: 'lessOrEqual',
    category: 'Logic',
    description: 'a ≤ b',
    code: 'export function lessOrEqual(a: number, b: number): boolean {\n  return a <= b;\n}\n',
  }),
  def({
    id: 'lib.greaterOrEqual',
    name: 'greaterOrEqual',
    category: 'Logic',
    description: 'a ≥ b',
    code: 'export function greaterOrEqual(a: number, b: number): boolean {\n  return a >= b;\n}\n',
  }),

  // --- Logic (extended) ---------------------------------------------------
  def({
    id: 'lib.and',
    name: 'and',
    category: 'Logic',
    description: 'a && b',
    code: 'export function and(a: boolean, b: boolean): boolean {\n  return a && b;\n}\n',
  }),
  def({
    id: 'lib.or',
    name: 'or',
    category: 'Logic',
    description: 'a || b',
    code: 'export function or(a: boolean, b: boolean): boolean {\n  return a || b;\n}\n',
  }),
  def({
    id: 'lib.not',
    name: 'not',
    category: 'Logic',
    description: '!value',
    code: 'export function not(value: boolean): boolean {\n  return !value;\n}\n',
  }),
  def({
    id: 'lib.isNil',
    name: 'isNil',
    category: 'Logic',
    description: 'True when value is null or undefined',
    code: 'export function isNil(value: unknown): boolean {\n  return value === null || value === undefined;\n}\n',
  }),
  def({
    id: 'lib.defaultTo',
    name: 'defaultTo',
    category: 'Logic',
    description: 'value ?? fallback',
    code: 'export function defaultTo<T>(value: T | null | undefined, fallback: T): T {\n  return value ?? fallback;\n}\n',
  }),

  // --- Strings ------------------------------------------------------------
  def({
    id: 'lib.concat',
    name: 'concat',
    category: 'Strings',
    description: 'a + b',
    code: 'export function concat(a: string, b: string): string {\n  return a + b;\n}\n',
  }),
  def({
    id: 'lib.joinStrings',
    name: 'joinStrings',
    category: 'Strings',
    description: 'a + separator + b (separator optional)',
    code: 'export function joinStrings(a: string, b: string, separator?: string): string {\n  return separator === undefined ? a + b : a + separator + b;\n}\n',
  }),
  def({
    id: 'lib.split',
    name: 'split',
    category: 'Strings',
    description: 'Split text on a separator into an array',
    code: 'export function split(text: string, separator: string): string[] {\n  return text.split(separator);\n}\n',
  }),
  def({
    id: 'lib.join',
    name: 'join',
    category: 'Strings',
    description: 'Join array items into a string with a separator',
    code: 'export function join<T>(items: T[], separator: string): string {\n  return items.join(separator);\n}\n',
  }),
  def({
    id: 'lib.uppercase',
    name: 'uppercase',
    category: 'Strings',
    description: 'Convert text to upper case',
    code: 'export function uppercase(text: string): string {\n  return text.toUpperCase();\n}\n',
  }),
  def({
    id: 'lib.lowercase',
    name: 'lowercase',
    category: 'Strings',
    description: 'Convert text to lower case',
    code: 'export function lowercase(text: string): string {\n  return text.toLowerCase();\n}\n',
  }),
  def({
    id: 'lib.trim',
    name: 'trim',
    category: 'Strings',
    description: 'Remove surrounding whitespace',
    code: 'export function trim(text: string): string {\n  return text.trim();\n}\n',
  }),
  def({
    id: 'lib.stringIncludes',
    name: 'stringIncludes',
    category: 'Strings',
    description: 'True when text contains search',
    code: 'export function stringIncludes(text: string, search: string): boolean {\n  return text.includes(search);\n}\n',
  }),
  def({
    id: 'lib.startsWith',
    name: 'startsWith',
    category: 'Strings',
    description: 'True when text starts with prefix',
    code: 'export function startsWith(text: string, prefix: string): boolean {\n  return text.startsWith(prefix);\n}\n',
  }),
  def({
    id: 'lib.endsWith',
    name: 'endsWith',
    category: 'Strings',
    description: 'True when text ends with suffix',
    code: 'export function endsWith(text: string, suffix: string): boolean {\n  return text.endsWith(suffix);\n}\n',
  }),
  def({
    id: 'lib.replaceAll',
    name: 'replaceAll',
    category: 'Strings',
    description: 'Replace every occurrence of search with replacement',
    code: 'export function replaceAll(text: string, search: string, replacement: string): string {\n  return text.replaceAll(search, replacement);\n}\n',
  }),
  def({
    id: 'lib.stringLength',
    name: 'stringLength',
    category: 'Strings',
    description: 'Number of characters in text',
    code: 'export function stringLength(text: string): number {\n  return text.length;\n}\n',
  }),
  def({
    id: 'lib.substring',
    name: 'substring',
    category: 'Strings',
    description: 'Slice of text from start to end (end optional)',
    code: 'export function substring(text: string, start: number, end?: number): string {\n  return text.slice(start, end);\n}\n',
  }),
  def({
    id: 'lib.padStart',
    name: 'padStart',
    category: 'Strings',
    description: 'Pad the start of text to length with fill (default space)',
    code: 'export function padStart(text: string, length: number, fill?: string): string {\n  return text.padStart(length, fill);\n}\n',
  }),
  def({
    id: 'lib.toNumber',
    name: 'toNumber',
    category: 'Strings',
    description: 'Parse text as a number (parseFloat)',
    code: 'export function toNumber(text: string): number {\n  return parseFloat(text);\n}\n',
  }),
  def({
    id: 'lib.toStringOf',
    name: 'toStringOf',
    category: 'Strings',
    description: 'Convert any value to its string form',
    code: 'export function toStringOf(value: unknown): string {\n  return String(value);\n}\n',
  }),

  // --- Arrays (extended) --------------------------------------------------
  def({
    id: 'lib.length',
    name: 'length',
    category: 'Arrays',
    description: 'Number of items in the array',
    code: 'export function length<T>(items: T[]): number {\n  return items.length;\n}\n',
  }),
  def({
    id: 'lib.first',
    name: 'first',
    category: 'Arrays',
    description: 'First item (undefined when empty)',
    code: 'export function first<T>(items: T[]): T | undefined {\n  return items.length > 0 ? items[0] : undefined;\n}\n',
  }),
  def({
    id: 'lib.last',
    name: 'last',
    category: 'Arrays',
    description: 'Last item (undefined when empty)',
    code: 'export function last<T>(items: T[]): T | undefined {\n  return items.length > 0 ? items[items.length - 1] : undefined;\n}\n',
  }),
  def({
    id: 'lib.at',
    name: 'at',
    category: 'Arrays',
    description: 'Item at index (negative counts from the end)',
    code: 'export function at<T>(items: T[], index: number): T | undefined {\n  return items.at(index);\n}\n',
  }),
  def({
    id: 'lib.arraySlice',
    name: 'arraySlice',
    category: 'Arrays',
    description: 'Slice of items from start to end (end optional)',
    code: 'export function arraySlice<T>(items: T[], start: number, end?: number): T[] {\n  return items.slice(start, end);\n}\n',
  }),
  def({
    id: 'lib.arrayConcat',
    name: 'arrayConcat',
    category: 'Arrays',
    description: 'Concatenate two arrays',
    code: 'export function arrayConcat<T>(a: T[], b: T[]): T[] {\n  return a.concat(b);\n}\n',
  }),
  def({
    id: 'lib.reverse',
    name: 'reverse',
    category: 'Arrays',
    description: 'Reversed copy of the array',
    code: 'export function reverse<T>(items: T[]): T[] {\n  return items.slice().reverse();\n}\n',
  }),
  def({
    id: 'lib.sortNumbers',
    name: 'sortNumbers',
    category: 'Arrays',
    description: 'Ascending numeric sort (copy)',
    code: 'export function sortNumbers(items: number[]): number[] {\n  return items.slice().sort(function (a, b) { return a - b; });\n}\n',
  }),
  def({
    id: 'lib.sortStrings',
    name: 'sortStrings',
    category: 'Arrays',
    description: 'Alphabetical sort (copy)',
    code: 'export function sortStrings(items: string[]): string[] {\n  return items.slice().sort();\n}\n',
  }),
  def({
    id: 'lib.unique',
    name: 'unique',
    category: 'Arrays',
    description: 'Distinct items, first occurrence wins',
    code: 'export function unique<T>(items: T[]): T[] {\n  return Array.from(new Set(items));\n}\n',
  }),
  def({
    id: 'lib.range',
    name: 'range',
    category: 'Arrays',
    description: 'Integers from start up to (excluding) end',
    code: 'export function range(start: number, end: number): number[] {\n  const result: number[] = [];\n  for (let i = start; i < end; i++) result.push(i);\n  return result;\n}\n',
  }),
  def({
    id: 'lib.flatten',
    name: 'flatten',
    category: 'Arrays',
    description: 'Flatten one level of nesting',
    code: 'export function flatten<T>(items: T[][]): T[] {\n  const result: T[] = [];\n  for (const inner of items) result.push(...inner);\n  return result;\n}\n',
  }),
  def({
    id: 'lib.arrayIncludes',
    name: 'arrayIncludes',
    category: 'Arrays',
    description: 'True when items contains value',
    code: 'export function arrayIncludes<T>(items: T[], value: T): boolean {\n  return items.includes(value);\n}\n',
  }),
  def({
    id: 'lib.indexOf',
    name: 'indexOf',
    category: 'Arrays',
    description: 'Index of value in items (−1 when absent)',
    code: 'export function indexOf<T>(items: T[], value: T): number {\n  return items.indexOf(value);\n}\n',
  }),
  def({
    id: 'lib.average',
    name: 'average',
    category: 'Arrays',
    description: 'Arithmetic mean (0 for an empty array)',
    code: 'export function average(items: number[]): number {\n  if (items.length === 0) return 0;\n  return items.reduce(function (acc, n) { return acc + n; }, 0) / items.length;\n}\n',
  }),
  def({
    id: 'lib.minOf',
    name: 'minOf',
    category: 'Arrays',
    description: 'Smallest number in the array',
    code: 'export function minOf(items: number[]): number {\n  return Math.min(...items);\n}\n',
  }),
  def({
    id: 'lib.maxOf',
    name: 'maxOf',
    category: 'Arrays',
    description: 'Largest number in the array',
    code: 'export function maxOf(items: number[]): number {\n  return Math.max(...items);\n}\n',
  }),
  def({
    id: 'lib.count',
    name: 'count',
    category: 'Arrays',
    description: 'How many items equal value',
    code: 'export function count<T>(items: T[], value: T): number {\n  let total = 0;\n  for (const item of items) if (item === value) total += 1;\n  return total;\n}\n',
  }),
  def({
    id: 'lib.take',
    name: 'take',
    category: 'Arrays',
    description: 'First n items',
    code: 'export function take<T>(items: T[], n: number): T[] {\n  return items.slice(0, n);\n}\n',
  }),
  def({
    id: 'lib.drop',
    name: 'drop',
    category: 'Arrays',
    description: 'Items after skipping the first n',
    code: 'export function drop<T>(items: T[], n: number): T[] {\n  return items.slice(n);\n}\n',
  }),
  def({
    id: 'lib.zip',
    name: 'zip',
    category: 'Arrays',
    description: 'Pair up two arrays into [a, b] tuples',
    code: 'export function zip<T, U>(a: T[], b: U[]): [T, U][] {\n  const len = Math.min(a.length, b.length);\n  const result: [T, U][] = [];\n  for (let i = 0; i < len; i++) result.push([a[i], b[i]]);\n  return result;\n}\n',
  }),

  // --- Higher-order (extended) --------------------------------------------
  def({
    id: 'lib.find',
    name: 'find',
    category: 'Arrays',
    description: 'First item where fn returns true',
    code: 'export function find<T>(items: T[], fn: (item: T, index: number) => boolean): T | undefined {\n  return items.find(fn);\n}\n',
  }),
  def({
    id: 'lib.some',
    name: 'some',
    category: 'Arrays',
    description: 'True when fn returns true for any item',
    code: 'export function some<T>(items: T[], fn: (item: T, index: number) => boolean): boolean {\n  return items.some(fn);\n}\n',
  }),
  def({
    id: 'lib.every',
    name: 'every',
    category: 'Arrays',
    description: 'True when fn returns true for every item',
    code: 'export function every<T>(items: T[], fn: (item: T, index: number) => boolean): boolean {\n  return items.every(fn);\n}\n',
  }),
  def({
    id: 'lib.sortBy',
    name: 'sortBy',
    category: 'Arrays',
    description: 'Sort by a key extracted from each item (copy)',
    code: 'export function sortBy<T>(items: T[], fn: (item: T) => number | string): T[] {\n  return items.slice().sort(function (a, b) {\n    const ka = fn(a);\n    const kb = fn(b);\n    if (typeof ka === "number" && typeof kb === "number") return ka - kb;\n    const sa = String(ka);\n    const sb = String(kb);\n    if (sa < sb) return -1;\n    if (sa > sb) return 1;\n    return 0;\n  });\n}\n',
  }),
  def({
    id: 'lib.groupBy',
    name: 'groupBy',
    category: 'Arrays',
    description: 'Group items into an object keyed by fn(item)',
    code: 'export function groupBy<T>(items: T[], fn: (item: T) => string): Record<string, T[]> {\n  const groups: Record<string, T[]> = {};\n  for (const item of items) {\n    const key = fn(item);\n    const bucket = groups[key];\n    if (bucket) bucket.push(item);\n    else groups[key] = [item];\n  }\n  return groups;\n}\n',
  }),
  def({
    id: 'lib.flatMap',
    name: 'flatMap',
    category: 'Arrays',
    description: 'Map each item to an array and flatten the results',
    code: 'export function flatMap<T, U>(items: T[], fn: (item: T, index: number) => U[]): U[] {\n  return items.flatMap(fn);\n}\n',
  }),

  // --- Objects ------------------------------------------------------------
  def({
    id: 'lib.getProp',
    name: 'getProp',
    category: 'Objects',
    description: 'Read the property key from obj',
    code: 'export function getProp<T extends object, K extends keyof T & string>(obj: T, key: K): T[K] {\n  return obj[key];\n}\n',
  }),
  def({
    id: 'lib.keys',
    name: 'keys',
    category: 'Objects',
    description: 'Own enumerable keys of obj',
    code: 'export function keys(obj: object): string[] {\n  return Object.keys(obj);\n}\n',
  }),
  def({
    id: 'lib.values',
    name: 'values',
    category: 'Objects',
    description: 'Own enumerable values of obj',
    code: 'export function values<T>(obj: Record<string, T>): T[] {\n  return Object.values(obj);\n}\n',
  }),
  def({
    id: 'lib.entries',
    name: 'entries',
    category: 'Objects',
    description: '[key, value] pairs of obj',
    code: 'export function entries<T>(obj: Record<string, T>): [string, T][] {\n  return Object.entries(obj);\n}\n',
  }),
  def({
    id: 'lib.fromEntries',
    name: 'fromEntries',
    category: 'Objects',
    description: 'Build an object from [key, value] pairs',
    code: 'export function fromEntries<T>(pairs: [string, T][]): Record<string, T> {\n  return Object.fromEntries(pairs);\n}\n',
  }),
  def({
    id: 'lib.merge',
    name: 'merge',
    category: 'Objects',
    description: 'Shallow-merge two objects (b wins)',
    code: 'export function merge<A extends object, B extends object>(a: A, b: B): A & B {\n  return { ...a, ...b };\n}\n',
  }),
  def({
    id: 'lib.has',
    name: 'has',
    category: 'Objects',
    description: 'True when obj has its own property key',
    code: 'export function has(obj: object, key: string): boolean {\n  return Object.hasOwn(obj, key);\n}\n',
  }),
  def({
    id: 'lib.jsonParse',
    name: 'jsonParse',
    category: 'Objects',
    description: 'Parse a JSON string into a value',
    code: 'export function jsonParse(text: string): unknown {\n  return JSON.parse(text);\n}\n',
  }),
  def({
    id: 'lib.jsonStringify',
    name: 'jsonStringify',
    category: 'Objects',
    description: 'Serialize a value to JSON text (indent optional)',
    code: 'export function jsonStringify(value: unknown, indent?: number): string {\n  return JSON.stringify(value, null, indent);\n}\n',
  }),

  // --- Effects (extended) -------------------------------------------------
  def({
    id: 'lib.fetchText',
    name: 'fetchText',
    category: 'Effects',
    description: 'GET a URL and return the response body as text',
    isEffect: true,
    isAsync: true,
    code: 'export async function fetchText(url: string): Promise<string> {\n  const res = await fetch(url);\n  if (!res.ok) throw new Error("HTTP " + res.status + " for " + url);\n  return res.text();\n}\n',
  }),
  def({
    id: 'lib.now',
    name: 'now',
    category: 'Effects',
    description: 'Current time in milliseconds since the epoch',
    isEffect: true,
    code: 'export function now(): number {\n  return Date.now();\n}\n',
  }),
  def({
    id: 'lib.logWarn',
    name: 'logWarn',
    category: 'Effects',
    description: 'Log a warning to the results panel (passes the value through)',
    isEffect: true,
    code: 'export function logWarn<T>(value: T, label?: string): T {\n  if (label !== undefined) console.warn(label, value);\n  else console.warn(value);\n  return value;\n}\n',
  }),
];

export const libraryById: ReadonlyMap<string, CodeDefinition> = new Map(
  libraryDefinitions.map((d) => [d.id, d]),
);
