import { def } from './define';
import type { CodeDefinition } from '../core/types';

/** Objects. */
export const objects: CodeDefinition[] = [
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
];
