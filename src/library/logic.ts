import { def } from './define';
import type { CodeDefinition } from '../core/types';

/** Logic. */
export const logic: CodeDefinition[] = [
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
];

/** Logic (extended). */
export const logicExtended: CodeDefinition[] = [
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
];
