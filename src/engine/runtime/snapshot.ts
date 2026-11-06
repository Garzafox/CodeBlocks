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

function cloneValue(
  v: unknown,
  depth: number,
  seen: Set<object>,
  state: CloneState,
): unknown {
  if (v === null) return null;
  switch (typeof v) {
    case 'undefined':
    case 'boolean':
    case 'number':
    case 'bigint':
      return v;
    case 'string':
      if (v.length > MAX_STRING) {
        state.truncated = true;
        return v.slice(0, MAX_STRING);
      }
      return v;
    case 'symbol':
      return String(v);
    case 'function':
      return { __fn: (v as { name?: string }).name ?? '' };
  }

  const obj = v as object;
  if (seen.has(obj)) {
    state.truncated = true;
    return MARK;
  }

  // Flat special cases (no recursion; allowed at any depth).
  if (obj instanceof Error) return `${obj.name}: ${obj.message}`;
  if (obj instanceof Date) return new Date(obj.getTime());
  if (obj instanceof RegExp) return String(obj);
  if (obj instanceof Map) return { __type: 'Map', size: obj.size };
  if (obj instanceof Set) return { __type: 'Set', size: obj.size };
  if (obj instanceof Promise) return 'Promise';
  if (obj instanceof ArrayBuffer) {
    return { __type: 'ArrayBuffer', byteLength: obj.byteLength };
  }
  if (ArrayBuffer.isView(obj)) {
    return {
      __type: obj.constructor?.name ?? 'TypedArray',
      byteLength: obj.byteLength,
    };
  }

  if (depth >= MAX_DEPTH) {
    state.truncated = true;
    return MARK;
  }

  if (Array.isArray(obj)) {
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

// ---------------------------------------------------------------------------
// Preview (short single-line rendering)
// ---------------------------------------------------------------------------

function previewValue(v: unknown, depth: number, seen: Set<object>): string {
  if (v === null) return 'null';
  switch (typeof v) {
    case 'undefined':
      return 'undefined';
    case 'boolean':
    case 'number':
      return String(v);
    case 'bigint':
      return `${v}n`;
    case 'string':
      return previewString(v);
    case 'symbol':
      return String(v);
    case 'function': {
      const name = (v as { name?: string }).name ?? '';
      return name ? `ƒ ${name}` : 'ƒ';
    }
  }

  const obj = v as object;
  if (seen.has(obj)) return MARK;

  if (obj instanceof Error) return `${obj.name}: ${obj.message}`;
  if (obj instanceof Date) {
    return Number.isNaN(obj.getTime()) ? 'Invalid Date' : obj.toISOString();
  }
  if (obj instanceof RegExp) return String(obj);
  if (obj instanceof Map) return `Map(${obj.size})`;
  if (obj instanceof Set) return `Set(${obj.size})`;
  if (obj instanceof Promise) return 'Promise';
  if (obj instanceof ArrayBuffer) return `ArrayBuffer(${obj.byteLength})`;
  if (ArrayBuffer.isView(obj)) {
    const length =
      (obj as { length?: number }).length ?? obj.byteLength;
    return `${obj.constructor?.name ?? 'TypedArray'}(${length})`;
  }

  if (Array.isArray(obj)) {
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

  const keys = Object.keys(obj);
  if (keys.length === 0) return '{}';
  if (depth >= PREVIEW_DEPTH) return '{…}';
  seen.add(obj);
  try {
    const parts = keys.slice(0, PREVIEW_ITEMS).map((key) => {
      let inner: string;
      try {
        inner = previewValue(
          (obj as Record<string, unknown>)[key],
          depth + 1,
          seen,
        );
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

function previewString(s: string): string {
  if (s.length <= PREVIEW_STRING) return JSON.stringify(s);
  return `${JSON.stringify(s.slice(0, PREVIEW_STRING)).slice(0, -1)}${MARK}"`;
}

function capPreview(s: string): string {
  return s.length > PREVIEW_MAX_LENGTH
    ? `${s.slice(0, PREVIEW_MAX_LENGTH - 1)}${MARK}`
    : s;
}
