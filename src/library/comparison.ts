import { def } from './define';
import type { CodeDefinition } from '../core/types';

/** Comparison. */
export const comparison: CodeDefinition[] = [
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
];
