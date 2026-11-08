import { def } from './define';
import type { CodeDefinition } from '../core/types';

/** Math. */
export const math: CodeDefinition[] = [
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
];

/** Math (extended). */
export const mathExtended: CodeDefinition[] = [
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
];
