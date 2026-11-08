import { def } from './define';
import type { CodeDefinition } from '../core/types';

/** Effects. */
export const effects: CodeDefinition[] = [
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
];

/** Effects (extended). */
export const effectsExtended: CodeDefinition[] = [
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
