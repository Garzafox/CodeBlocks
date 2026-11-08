import { describe, expect, it } from 'vitest';
import { snapshotValue } from './snapshot';

describe('snapshotValue', () => {
  it('renders primitives as-is', () => {
    expect(snapshotValue(21)).toEqual({ preview: '21', value: 21 });
    expect(snapshotValue(true)).toEqual({ preview: 'true', value: true });
    expect(snapshotValue(null)).toEqual({ preview: 'null', value: null });
    expect(snapshotValue(undefined)).toEqual({
      preview: 'undefined',
      value: undefined,
    });
    expect(snapshotValue('hi')).toEqual({ preview: '"hi"', value: 'hi' });
    expect(snapshotValue(NaN).preview).toBe('NaN');
    expect(Number.isNaN(snapshotValue(NaN).value)).toBe(true);
  });

  it('truncates long strings to 200 chars', () => {
    const snap = snapshotValue('a'.repeat(300));
    expect(snap.value).toBe('a'.repeat(200));
    expect(snap.truncated).toBe(true);
    expect(snap.preview).toBe(`"${'a'.repeat(40)}…"`);
  });

  it('renders functions as ƒ previews with {__fn} values', () => {
    function square(x: number): number {
      return x * x;
    }
    expect(snapshotValue(square)).toEqual({
      preview: 'ƒ square',
      value: { __fn: 'square' },
    });
    const anonymous = [() => 0][0];
    // Array-wrapped so the arrow gets no inferred name.
    const snap = snapshotValue(anonymous);
    expect(snap.preview).toBe('ƒ');
    expect(snap.value).toEqual({ __fn: '' });
  });

  it('caps arrays at 20 items per level', () => {
    const snap = snapshotValue(Array.from({ length: 30 }, (_, i) => i + 1));
    expect(snap.value).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    expect(snap.truncated).toBe(true);
    expect(snap.preview).toBe('[1, 2, 3, …+27]');
  });

  it('caps objects at 20 keys per level', () => {
    const wide: Record<string, number> = {};
    for (let i = 0; i < 25; i++) wide[`k${i}`] = i;
    const snap = snapshotValue(wide);
    expect(Object.keys(snap.value as object)).toHaveLength(20);
    expect(snap.truncated).toBe(true);
    expect(snap.preview).toBe('{k0: 0, k1: 1, k2: 2, …+22}');
  });

  it('clones containers up to depth 4 and marks deeper levels', () => {
    let four: unknown = 1;
    for (let i = 0; i < 4; i++) four = [four];
    expect(snapshotValue(four)).toEqual({
      preview: '[[[…]]]',
      value: [[[[1]]]],
    });

    let six: unknown = 1;
    for (let i = 0; i < 6; i++) six = [six];
    const snap = snapshotValue(six);
    expect(snap.value).toEqual([[[['…']]]]);
    expect(snap.truncated).toBe(true);
  });

  it('is cycle-safe', () => {
    interface Cyclic {
      a: number;
      self?: Cyclic;
    }
    const o: Cyclic = { a: 1 };
    o.self = o;
    const snap = snapshotValue(o);
    expect(snap.value).toEqual({ a: 1, self: '…' });
    expect(snap.truncated).toBe(true);
    expect(snap.preview).toBe('{a: 1, self: …}');

    const arr: unknown[] = [1];
    arr.push(arr);
    expect(snapshotValue(arr).value).toEqual([1, '…']);
  });

  it('allows shared (non-cyclic) references', () => {
    const shared = { x: 1 };
    const snap = snapshotValue([shared, shared]);
    expect(snap.value).toEqual([{ x: 1 }, { x: 1 }]);
    expect(snap.truncated).toBeUndefined();
  });

  it('previews Map/Set by size', () => {
    const map = snapshotValue(
      new Map([
        [1, 'a'],
        [2, 'b'],
      ]),
    );
    expect(map.preview).toBe('Map(2)');
    expect(map.value).toEqual({ __type: 'Map', size: 2 });
    const set = snapshotValue(new Set([1, 2, 3]));
    expect(set.preview).toBe('Set(3)');
    expect(set.value).toEqual({ __type: 'Set', size: 3 });
  });

  it('renders Errors as name + message', () => {
    const snap = snapshotValue(new TypeError('boom'));
    expect(snap.preview).toBe('TypeError: boom');
    expect(snap.value).toBe('TypeError: boom');
  });

  it('survives throwing getters', () => {
    const hostile = {
      ok: 1,
      get boom(): number {
        throw new Error('nope');
      },
    };
    const snap = snapshotValue(hostile);
    expect((snap.value as Record<string, unknown>).ok).toBe(1);
    expect((snap.value as Record<string, unknown>).boom).toBe('…');
    expect(snap.truncated).toBe(true);
  });

  it('always produces structured-clone-safe values', () => {
    interface Nasty {
      fn: () => void;
      sym: symbol;
      err: Error;
      map: Map<string, () => void>;
      set: Set<symbol>;
      prom: Promise<number>;
      date: Date;
      re: RegExp;
      nested: unknown[];
      self?: Nasty;
    }
    const nasty: Nasty = {
      fn: () => {},
      sym: Symbol('s'),
      err: new Error('e'),
      map: new Map([['f', () => {}]]),
      set: new Set([Symbol('x')]),
      prom: Promise.resolve(1),
      date: new Date(0),
      re: /x/g,
      nested: [[[[[() => {}]]]]],
    };
    nasty.self = nasty;
    const snap = snapshotValue(nasty);
    expect(() => structuredClone(snap.value)).not.toThrow();
    expect(typeof snap.preview).toBe('string');
    expect(snap.preview.includes('\n')).toBe(false);
  });

  it('keeps previews single-line and bounded', () => {
    const big = Array.from({ length: 20 }, () => 'x'.repeat(60));
    const snap = snapshotValue(big);
    expect(snap.preview.length).toBeLessThanOrEqual(120);
    expect(snap.preview.includes('\n')).toBe(false);
  });
});
