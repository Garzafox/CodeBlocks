import { describe, expect, it } from 'vitest';
import {
  isStackOverflow,
  RECURSION_HELP,
  TraceRuntime,
  type TraceRuntimeOptions,
} from './trace-runtime';
import type { TraceEvent } from '../../core/contracts';

interface Harness {
  rt: TraceRuntime;
  flushes: TraceEvent[][];
  all(): TraceEvent[];
  tick(ms: number): void;
}

function byType<T extends TraceEvent['type']>(
  events: TraceEvent[],
  type: T,
): Extract<TraceEvent, { type: T }>[] {
  return events.filter(
    (e): e is Extract<TraceEvent, { type: T }> => e.type === type,
  );
}

function makeRuntime(opts: Partial<TraceRuntimeOptions> = {}): Harness {
  const flushes: TraceEvent[][] = [];
  let clock = 0;
  const rt = new TraceRuntime({
    flush: (events) => flushes.push(events),
    now: () => clock,
    ...opts,
  });
  return {
    rt,
    flushes,
    all: () => flushes.flat(),
    tick: (ms) => {
      clock += ms;
    },
  };
}

describe('TraceRuntime', () => {
  it('emits correctly shaped, ordered events for a nested call', () => {
    // Simulates the instrumented bundle for: main() { double(21) }.
    const { rt, all, tick } = makeRuntime();

    rt.enterDef('main'); // root frame — no call-enter
    expect(rt.n('main', 'n_lit', 21)).toBe(21);
    tick(2);
    rt.s('main', 'n_call');
    rt.enterDef('double');
    rt.s('double', 'n_mul');
    expect(rt.n('double', 'n_mul', 42)).toBe(42);
    expect(rt.ret('double', 42)).toBe(42);
    rt.exitDef();
    rt.n('main', 'n_call', 42);
    rt.ret('main', 42);
    rt.exitDef(); // root — no call-exit
    rt.flushNow();

    const events = all();
    expect(events.map((e) => e.type)).toEqual([
      'node-end', // n_lit
      'port-value', // n_lit out
      'node-start', // n_call
      'call-enter', // main → double
      'node-start', // n_mul
      'node-end', // n_mul
      'port-value', // n_mul out
      'call-exit', // double → main
      'node-end', // n_call
      'port-value', // n_call out
    ]);

    // seq is contiguous from 0; t is relative to run start.
    expect(events.map((e) => e.seq)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(events[0].t).toBe(0);
    expect(events[2].t).toBe(2);

    const [litEnd, litValue] = events;
    expect(litEnd).toMatchObject({
      type: 'node-end',
      callPath: [],
      defId: 'main',
      nodeId: 'n_lit',
    });
    expect(litValue).toMatchObject({
      type: 'port-value',
      callPath: [],
      defId: 'main',
      nodeId: 'n_lit',
      portId: 'out',
      snapshot: { preview: '21', value: 21 },
    });

    expect(events[3]).toMatchObject({
      type: 'call-enter',
      callPath: [],
      callerNodeId: 'n_call',
      callerDefId: 'main',
      defId: 'double',
    });
    // Events inside the callee carry the caller node on their callPath.
    expect(events[4]).toMatchObject({
      type: 'node-start',
      callPath: ['n_call'],
      defId: 'double',
      nodeId: 'n_mul',
    });
    expect(events[6]).toMatchObject({
      type: 'port-value',
      callPath: ['n_call'],
      snapshot: { preview: '42', value: 42 },
    });
    expect(events[7]).toMatchObject({
      type: 'call-exit',
      callPath: [],
      callerNodeId: 'n_call',
      callerDefId: 'main',
      defId: 'double',
    });

    // ret in the root frame records the entry's return value.
    expect(rt.entryReturn).toMatchObject({ preview: '42', value: 42 });
    expect(rt.truncated).toBe(false);
  });

  it('derives callPath two levels deep for repeated HOF invocations', () => {
    // main's n_map calls lib map (uninstrumented code def), which invokes the
    // graph def double three times; double's n_inc calls the graph def inc.
    const { rt, all } = makeRuntime();

    rt.enterDef('main');
    rt.s('main', 'n_map');
    for (let i = 1; i <= 3; i++) {
      rt.enterDef('double'); // pending caller: main's n_map, every time
      rt.s('double', 'n_inc');
      rt.enterDef('inc');
      rt.s('inc', 'n_add');
      rt.n('inc', 'n_add', i + 1);
      rt.ret('inc', i + 1);
      rt.exitDef();
      rt.n('double', 'n_inc', i + 1);
      rt.ret('double', i + 1);
      rt.exitDef();
    }
    rt.n('main', 'n_map', [2, 3, 4]);
    rt.exitDef();
    rt.flushNow();

    const events = all();

    // One caller node, repeated enter/exit pairs — all attributed to n_map.
    const doubleEnters = byType(events, 'call-enter').filter(
      (e) => e.defId === 'double',
    );
    expect(doubleEnters).toHaveLength(3);
    for (const e of doubleEnters) {
      expect(e).toMatchObject({
        callPath: [],
        callerNodeId: 'n_map',
        callerDefId: 'main',
      });
    }
    const doubleExits = byType(events, 'call-exit').filter(
      (e) => e.defId === 'double',
    );
    expect(doubleExits).toHaveLength(3);

    // Second level: inc entered from double's n_inc, one level down.
    const incEnters = byType(events, 'call-enter').filter(
      (e) => e.defId === 'inc',
    );
    expect(incEnters).toHaveLength(3);
    for (const e of incEnters) {
      expect(e).toMatchObject({
        callPath: ['n_map'],
        callerNodeId: 'n_inc',
        callerDefId: 'double',
      });
    }

    // Node events two frames deep carry the full chain from the root.
    const addStarts = byType(events, 'node-start').filter(
      (e) => e.nodeId === 'n_add',
    );
    expect(addStarts).toHaveLength(3);
    for (const e of addStarts) {
      expect(e.callPath).toEqual(['n_map', 'n_inc']);
    }

    // Events in double's own body sit one level deep.
    const incNodeEnds = byType(events, 'node-end').filter(
      (e) => e.nodeId === 'n_inc',
    );
    for (const e of incNodeEnds) {
      expect(e.callPath).toEqual(['n_map']);
    }

    const mapValue = byType(events, 'port-value').find(
      (e) => e.nodeId === 'n_map',
    );
    expect(mapValue).toMatchObject({
      snapshot: { preview: '[2, 3, 4]', value: [2, 3, 4] },
    });

    // seq strictly increasing across the whole run.
    for (let i = 1; i < events.length; i++) {
      expect(events[i].seq).toBe(events[i - 1].seq + 1);
    }
  });

  it('stops recording at maxEvents but keeps counting and functioning', () => {
    const { rt, all } = makeRuntime({ maxEvents: 5 });

    rt.enterDef('main');
    for (let i = 0; i < 5; i++) {
      // Each n() attempts two events (node-end + port-value).
      expect(rt.n('main', `n_${i}`, i)).toBe(i);
    }
    rt.flushNow();

    expect(all()).toHaveLength(5);
    expect(all().map((e) => e.seq)).toEqual([0, 1, 2, 3, 4]);
    expect(rt.truncated).toBe(true);
    expect(rt.totalEvents).toBe(10);
    expect(rt.recordedEvents).toBe(5);

    // Past the cap the API still passes values through and tracks frames.
    expect(rt.n('main', 'n_more', 'still works')).toBe('still works');
    rt.s('main', 'n_last');
    expect(rt.lastStartedNode()).toEqual({ defId: 'main', nodeId: 'n_last' });
    rt.flushNow();
    expect(all()).toHaveLength(5); // nothing new recorded
    expect(rt.totalEvents).toBe(13);
  });

  it('flushes when the batch size is reached', () => {
    const { rt, flushes } = makeRuntime({ flushBatchSize: 4 });
    rt.enterDef('main');
    rt.log('log', [1]);
    rt.log('log', [2]);
    rt.log('log', [3]);
    expect(flushes).toHaveLength(0); // buffered, clock has not advanced
    rt.log('log', [4]);
    expect(flushes).toHaveLength(1);
    expect(flushes[0]).toHaveLength(4);
  });

  it('flushes when the flush interval has elapsed', () => {
    const { rt, flushes, tick } = makeRuntime();
    rt.enterDef('main');
    rt.log('log', ['a']);
    expect(flushes).toHaveLength(0);
    tick(20); // > 16ms
    rt.log('log', ['b']);
    expect(flushes).toHaveLength(1);
    expect(flushes[0]).toHaveLength(2);
    rt.flushNow();
    expect(flushes).toHaveLength(1); // empty buffer → no extra flush
  });

  it('emits log events with snapshotted parts', () => {
    const { rt, all } = makeRuntime();
    rt.enterDef('main');
    rt.log('warn', ['hi', { a: 1 }]);
    rt.flushNow();
    const [event] = all();
    expect(event).toMatchObject({
      type: 'log',
      seq: 0,
      level: 'warn',
      parts: [
        { preview: '"hi"', value: 'hi' },
        { preview: '{a: 1}', value: { a: 1 } },
      ],
    });
  });

  it('attributes errors to the last-started node', () => {
    const { rt, all } = makeRuntime();
    rt.enterDef('main');
    rt.s('main', 'n_fetch');
    rt.error('boom');
    rt.error('elsewhere', 'other', 'n_other');
    rt.flushNow();
    const errors = byType(all(), 'error');
    expect(errors).toHaveLength(2);
    expect(errors[0]).toMatchObject({
      type: 'error',
      message: 'boom',
      defId: 'main',
      nodeId: 'n_fetch',
    });
    expect(errors[1]).toMatchObject({
      type: 'error',
      message: 'elsewhere',
      defId: 'other',
      nodeId: 'n_other',
    });
  });

  it('attributes errors thrown inside a callee to the innermost node', () => {
    const { rt, all } = makeRuntime();
    rt.enterDef('main');
    rt.s('main', 'n_call');
    rt.enterDef('double');
    rt.s('double', 'n_div');
    rt.error('division exploded');
    rt.flushNow();
    const error = all().find((e) => e.type === 'error');
    expect(error).toMatchObject({
      message: 'division exploded',
      defId: 'double',
      nodeId: 'n_div',
    });
  });
});

describe('recursion depth guard', () => {
  it('allows recursion up to the cap and derives a callPath per level', () => {
    const { rt, all } = makeRuntime({ maxDepth: 4, maxEvents: 1000 });
    rt.enterDef('main'); // depth 1
    for (let i = 0; i < 3; i++) {
      rt.s('fib', `n_rec${i}`);
      rt.enterDef('fib'); // depths 2, 3, 4
    }
    rt.flushNow();
    const enters = byType(all(), 'call-enter');
    expect(enters).toHaveLength(3);
    expect(enters.map((e) => e.callPath)).toEqual([
      [],
      ['n_rec0'],
      ['n_rec0', 'n_rec1'],
    ]);
  });

  it('throws past the cap instead of overflowing the stack', () => {
    const { rt } = makeRuntime({ maxDepth: 2 });
    rt.enterDef('main');
    rt.enterDef('fib');
    expect(() => rt.enterDef('fib')).toThrow(RangeError);
    expect(() => rt.enterDef('fib')).toThrow(
      /Maximum call depth of 2 exceeded — check that every recursive path reaches a base case/,
    );
  });

  it('recognises engine stack overflows but not its own refusal', () => {
    // The worker rewrites these into the same advice, so a body too heavy for
    // the depth guard to catch first still explains itself.
    // V8 / JavaScriptCore.
    expect(isStackOverflow(new RangeError('Maximum call stack size exceeded'))).toBe(true);
    // SpiderMonkey throws a Firefox-only InternalError, not a RangeError.
    expect(isStackOverflow(new Error('too much recursion'))).toBe(true);
    // The depth guard's own error is already actionable — leave it alone.
    expect(
      isStackOverflow(new RangeError(`Maximum call depth of 500 exceeded — ${RECURSION_HELP}.`)),
    ).toBe(false);
    expect(isStackOverflow(new Error('nope'))).toBe(false);
    expect(isStackOverflow('boom')).toBe(false);
  });

  it('does not push the frame it refused, so unwinding stays balanced', () => {
    // Each generated body calls exitDef in a `finally`; enterDef runs *before*
    // that try, so a rejected frame must leave the stack untouched or every
    // subsequent pop would be off by one.
    const { rt, all } = makeRuntime({ maxDepth: 2 });
    rt.enterDef('main');
    rt.s('main', 'n_call');
    rt.enterDef('fib');
    expect(() => rt.enterDef('fib')).toThrow();
    rt.exitDef(); // unwind fib
    rt.exitDef(); // unwind main
    rt.flushNow();
    expect(byType(all(), 'call-exit')).toHaveLength(1);
    // Back at the root, so the next entry is a root frame again.
    rt.enterDef('main');
    expect(() => rt.enterDef('fib')).not.toThrow();
  });
});
