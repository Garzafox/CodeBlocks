import { def } from './define';
import type { CodeDefinition } from '../core/types';

/** Higher-order. */
export const higherOrder: CodeDefinition[] = [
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
];

/** Higher-order (extended). */
export const higherOrderExtended: CodeDefinition[] = [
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
];
