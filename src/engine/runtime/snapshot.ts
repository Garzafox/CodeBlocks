/**
 * Value snapshotting for the trace runtime. Pure and unit-testable.
 *
 * `snapshotValue` renders any runtime value into a `ValueSnapshot`:
 *  - `value`: a structured-clone-safe deep copy, truncated to depth ≤ 4,
 *    ≤ 20 items per level, strings ≤ 200 chars. Functions become
 *    `{__fn: name}`, Map/Set become size markers, Errors become
 *    `"Name: message"` strings, cycles become `'…'`.
 *  - `preview`: a short single-line human rendering, e.g. `[1, 2, 3, …+7]`,
 *    `"hi"`, `ƒ square`.
 */

import type { ValueSnapshot } from '../../core/contracts';

const MAX_DEPTH = 4;
const MAX_ITEMS = 20;
const MAX_STRING = 200;

const PREVIEW_DEPTH = 2;
const PREVIEW_ITEMS = 3;
const PREVIEW_STRING = 40;
const PREVIEW_MAX_LENGTH = 120;

const MARK = '…';

interface CloneState {
  truncated: boolean;
}

export function snapshotValue(v: unknown): ValueSnapshot {
  try {
    const state: CloneState = { truncated: false };
    const value = cloneValue(v, 0, new Set(), state);
    const snapshot: ValueSnapshot = {
      preview: capPreview(previewValue(v, 0, new Set())),
      value,
    };
    if (state.truncated) snapshot.truncated = true;
    return snapshot;
  } catch {
    // Never let a hostile value (throwing getters/proxies) break tracing.
    return { preview: '⚠ unserializable', value: '⚠ unserializable', truncated: true };
  }
}

// ---------------------------------------------------------------------------
// Clone (structured-clone-safe deep copy)
// ---------------------------------------------------------------------------

/** Marks "this helper does not handle the value". */
const NO_MATCH: unique symbol = Symbol('no-match');

function cloneScalar(v: unknown, state: CloneState): unknown | typeof NO_MATCH {
  if (v === null) return null;
  const type = typeof v;
  if (type === 'string') return cloneString(v as string, state);
  if (PLAIN_TYPES.has(type)) return v;
  if (type === 'symbol') return String(v);
  if (type === 'function') return { __fn: (v as { name?: string }).name ?? '' };
  return NO_MATCH;
}

const PLAIN_TYPES = new Set(['undefined', 'boolean', 'number', 'bigint']);

function cloneString(v: string, state: CloneState): string {
  if (v.length <= MAX_STRING) return v;
  state.truncated = true;
  return v.slice(0, MAX_STRING);
}

/** Flat special cases (no recursion; allowed at any depth). */
function cloneSpecial(obj: object): unknown | typeof NO_MATCH {
  if (obj instanceof Error) return `${obj.name}: ${obj.message}`;
  if (obj instanceof Date) return new Date(obj.getTime());
  if (obj instanceof RegExp) return String(obj);
  if (obj instanceof Map) return { __type: 'Map', size: obj.size };
  if (obj instanceof Set) return { __type: 'Set', size: obj.size };
  if (obj instanceof Promise) return 'Promise';
  return cloneBinary(obj);
}

function cloneBinary(obj: object): unknown | typeof NO_MATCH {
  if (obj instanceof ArrayBuffer) {
    return { __type: 'ArrayBuffer', byteLength: obj.byteLength };
  }
  if (ArrayBuffer.isView(obj)) {
    return {
      __type: obj.constructor?.name ?? 'TypedArray',
      byteLength: obj.byteLength,
    };
  }
  return NO_MATCH;
}

function cloneArray(
  obj: unknown[],
  depth: number,
  seen: Set<object>,
  state: CloneState,
): unknown[] {
  seen.add(obj);
  try {
    const out: unknown[] = [];
    const limit = Math.min(obj.length, MAX_ITEMS);
    for (let i = 0; i < limit; i++) {
      out.push(cloneValue(obj[i], depth + 1, seen, state));
    }
    if (obj.length > MAX_ITEMS) state.truncated = true;
    return out;
  } finally {
    seen.delete(obj);
  }
}

function cloneObject(
  obj: object,
  depth: number,
  seen: Set<object>,
  state: CloneState,
): Record<string, unknown> {
  seen.add(obj);
  try {
    const out: Record<string, unknown> = {};
    const keys = Object.keys(obj);
    const limit = Math.min(keys.length, MAX_ITEMS);
    for (let i = 0; i < limit; i++) {
      const key = keys[i];
      try {
        out[key] = cloneValue(
          (obj as Record<string, unknown>)[key],
          depth + 1,
          seen,
          state,
        );
      } catch {
        // Throwing getter — keep the key, mark the value unreadable.
        out[key] = MARK;
        state.truncated = true;
      }
    }
    if (keys.length > MAX_ITEMS) state.truncated = true;
    return out;
  } finally {
    seen.delete(obj);
  }
}

function cloneValue(
  v: unknown,
  depth: number,
  seen: Set<object>,
  state: CloneState,
): unknown {
  const scalar = cloneScalar(v, state);
  if (scalar !== NO_MATCH) return scalar;

  const obj = v as object;
  if (seen.has(obj)) {
    state.truncated = true;
    return MARK;
  }
  const special = cloneSpecial(obj);
  if (special !== NO_MATCH) return special;

  if (depth >= MAX_DEPTH) {
    state.truncated = true;
    return MARK;
  }
  if (Array.isArray(obj)) return cloneArray(obj, depth, seen, state);
  return cloneObject(obj, depth, seen, state);
}

// ---------------------------------------------------------------------------
// Preview (short single-line rendering)
// ---------------------------------------------------------------------------

const STRINGIFIED_TYPES = new Set(['undefined', 'boolean', 'number', 'symbol']);

function previewScalar(v: unknown): string | typeof NO_MATCH {
  if (v === null) return 'null';
  const type = typeof v;
  if (type === 'string') return previewString(v as string);
  if (STRINGIFIED_TYPES.has(type)) return String(v);
  if (type === 'bigint') return `${v}n`;
  if (type === 'function') {
    const name = (v as { name?: string }).name ?? '';
    return name ? `ƒ ${name}` : 'ƒ';
  }
  return NO_MATCH;
}

function previewSpecial(obj: object): string | typeof NO_MATCH {
  if (obj instanceof Error) return `${obj.name}: ${obj.message}`;
  if (obj instanceof Date) {
    return Number.isNaN(obj.getTime()) ? 'Invalid Date' : obj.toISOString();
  }
  if (obj instanceof RegExp) return String(obj);
  if (obj instanceof Map) return `Map(${obj.size})`;
  if (obj instanceof Set) return `Set(${obj.size})`;
  if (obj instanceof Promise) return 'Promise';
  return previewBinary(obj);
}

function previewBinary(obj: object): string | typeof NO_MATCH {
  if (obj instanceof ArrayBuffer) return `ArrayBuffer(${obj.byteLength})`;
  if (ArrayBuffer.isView(obj)) {
    const length = (obj as { length?: number }).length ?? obj.byteLength;
    return `${obj.constructor?.name ?? 'TypedArray'}(${length})`;
  }
  return NO_MATCH;
}

function previewArray(obj: unknown[], depth: number, seen: Set<object>): string {
  if (obj.length === 0) return '[]';
  if (depth >= PREVIEW_DEPTH) return '[…]';
  seen.add(obj);
  try {
    const parts = obj
      .slice(0, PREVIEW_ITEMS)
      .map((item) => previewValue(item, depth + 1, seen));
    if (obj.length > PREVIEW_ITEMS) {
      parts.push(`${MARK}+${obj.length - PREVIEW_ITEMS}`);
    }
    return `[${parts.join(', ')}]`;
  } finally {
    seen.delete(obj);
  }
}

function previewObject(obj: object, depth: number, seen: Set<object>): string {
  const keys = Object.keys(obj);
  if (keys.length === 0) return '{}';
  if (depth >= PREVIEW_DEPTH) return '{…}';
  seen.add(obj);
  try {
    const parts = keys.slice(0, PREVIEW_ITEMS).map((key) => {
      let inner: string;
      try {
        inner = previewValue((obj as Record<string, unknown>)[key], depth + 1, seen);
      } catch {
        inner = MARK;
      }
      return `${key}: ${inner}`;
    });
    if (keys.length > PREVIEW_ITEMS) {
      parts.push(`${MARK}+${keys.length - PREVIEW_ITEMS}`);
    }
    return `{${parts.join(', ')}}`;
  } finally {
    seen.delete(obj);
  }
}

function previewValue(v: unknown, depth: number, seen: Set<object>): string {
  const scalar = previewScalar(v);
  if (scalar !== NO_MATCH) return scalar;

  const obj = v as object;
  if (seen.has(obj)) return MARK;
  const special = previewSpecial(obj);
  if (special !== NO_MATCH) return special;

  if (Array.isArray(obj)) return previewArray(obj, depth, seen);
  return previewObject(obj, depth, seen);
}

function previewString(s: string): string {
  if (s.length <= PREVIEW_STRING) return JSON.stringify(s);
  return `${JSON.stringify(s.slice(0, PREVIEW_STRING)).slice(0, -1)}${MARK}"`;
}

function capPreview(s: string): string {
  return s.length > PREVIEW_MAX_LENGTH
    ? `${s.slice(0, PREVIEW_MAX_LENGTH - 1)}${MARK}`
    : s;
}
