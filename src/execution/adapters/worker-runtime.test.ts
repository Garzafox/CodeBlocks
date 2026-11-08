import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExecuteOptions, RunHandle, TraceEvent } from '../../modeling';
import { MAX_TIMEOUT_MS, MIN_TIMEOUT_MS } from '../sandbox-policy';
import { WorkerRuntime, type WorkerLike } from './worker-runtime';
import type { RunMessage } from './worker-protocol';

/** A worker that the test controls. It runs no code. */
class FakeWorker implements WorkerLike {
  onmessage: WorkerLike['onmessage'] = null;
  onmessageerror: WorkerLike['onmessageerror'] = null;
  onerror: WorkerLike['onerror'] = null;
  readonly received: RunMessage[] = [];
  terminated = false;

  postMessage(message: RunMessage): void {
    this.received.push(message);
  }
  terminate(): void {
    this.terminated = true;
  }
  /** The worker sends a message to the main thread. */
  send(data: unknown): void {
    this.onmessage?.({ data });
  }
}

const logEvent = (seq: number): TraceEvent => ({
  type: 'log',
  seq,
  t: seq,
  level: 'log',
  parts: [{ preview: String(seq), value: seq }],
});

let worker: FakeWorker;
let seen: TraceEvent[];

function start(extra: Partial<ExecuteOptions> = {}): RunHandle {
  const runtime = new WorkerRuntime(() => worker);
  const started = runtime.execute({
    bundleTs: 'function main() { return 1; }',
    entryIsAsync: false,
    onEvent: (batch) => seen.push(...batch),
    ...extra,
  });
  if (!started.ok) throw new Error(started.error.message);
  return started.value;
}

beforeEach(() => {
  vi.useFakeTimers();
  worker = new FakeWorker();
  seen = [];
});

afterEach(() => {
  vi.useRealTimers();
});

describe('WorkerRuntime time limit and cancel', () => {
  it('sends the transpiled program and the limits to the worker', () => {
    start({ timeoutMs: 5000, maxEvents: 50 });
    expect(worker.received).toHaveLength(1);
    expect(worker.received[0]).toMatchObject({
      type: 'run',
      entryIsAsync: false,
      maxEvents: 50,
      timeoutMs: 5000,
    });
    expect(worker.received[0]?.js).toContain('function main()');
  });

  it('ends the run with the status timeout and stops the worker', async () => {
    const handle = start({ timeoutMs: 2000 });
    await vi.advanceTimersByTimeAsync(1999);
    expect(worker.terminated).toBe(false);
    await vi.advanceTimersByTimeAsync(1);

    const outcome = await handle.done;
    expect(outcome.status).toBe('timeout');
    expect(outcome.error).toContain('2000');
    expect(worker.terminated).toBe(true);
  });

  it('uses the default limit of 10 seconds', async () => {
    const handle = start();
    await vi.advanceTimersByTimeAsync(9999);
    expect(worker.terminated).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect((await handle.done).status).toBe('timeout');
  });

  it('keeps a limit that is too large or too small inside the allowed range', async () => {
    start({ timeoutMs: MAX_TIMEOUT_MS * 10 });
    expect(worker.received[0]?.timeoutMs).toBe(MAX_TIMEOUT_MS);
    worker = new FakeWorker();
    start({ timeoutMs: 1 });
    expect(worker.received[0]?.timeoutMs).toBe(MIN_TIMEOUT_MS);
    worker = new FakeWorker();
    start({ timeoutMs: Number.NaN });
    expect(worker.received[0]?.timeoutMs).toBe(10_000);
  });

  it('ends the run with the status cancelled when the main thread cancels', async () => {
    const handle = start();
    handle.cancel();

    expect((await handle.done).status).toBe('cancelled');
    expect(worker.terminated).toBe(true);
  });

  it('ignores a message that arrives after a cancel', async () => {
    const handle = start();
    handle.cancel();
    worker.send({ type: 'events', events: [logEvent(0)], truncated: false });
    worker.send({
      type: 'done',
      result: { preview: '1', value: 1 },
      durationMs: 1,
      truncated: false,
    });

    expect((await handle.done).status).toBe('cancelled');
    expect(seen).toEqual([]);
  });

  it('does not let the timer end a run that finished', async () => {
    const handle = start({ timeoutMs: 1000 });
    worker.send({
      type: 'done',
      result: { preview: '1', value: 1 },
      durationMs: 4,
      truncated: false,
    });
    await vi.advanceTimersByTimeAsync(5000);

    expect(await handle.done).toMatchObject({ status: 'ok', durationMs: 4 });
  });
});

describe('WorkerRuntime messages', () => {
  it('forwards events and ends with the result of the program', async () => {
    const handle = start();
    worker.send({ type: 'events', events: [logEvent(0), logEvent(1)], truncated: false });
    worker.send({
      type: 'done',
      result: { preview: '1', value: 1 },
      durationMs: 9,
      truncated: false,
    });

    expect(seen.map((e) => e.seq)).toEqual([0, 1]);
    expect(await handle.done).toMatchObject({ status: 'ok', result: { preview: '1' } });
  });

  it('reports an error of the program as the status error', async () => {
    const handle = start();
    worker.send({ type: 'error', error: 'boom', durationMs: 2, truncated: false });
    expect(await handle.done).toMatchObject({ status: 'error', error: 'boom' });
  });

  it.each([
    ['text', 'hello'],
    ['an unknown type', { type: 'steal' }],
    [
      'an event with a wrong field',
      { type: 'events', events: [{ type: 'log' }], truncated: false },
    ],
  ])('ends the run with an error when the worker sends %s', async (_name, message) => {
    const handle = start();
    worker.send(message);

    const outcome = await handle.done;
    expect(outcome.status).toBe('error');
    expect(outcome.error).toContain('not valid');
    expect(worker.terminated).toBe(true);
  });

  it('cuts the events that go over the limit', async () => {
    const handle = start({ maxEvents: 2 });
    const many = Array.from({ length: 300 }, (_, i) => logEvent(i));
    worker.send({ type: 'events', events: many, truncated: false });
    worker.send({ type: 'events', events: many, truncated: false });
    worker.send({
      type: 'done',
      result: { preview: '1', value: 1 },
      durationMs: 1,
      truncated: false,
    });

    expect(seen).toHaveLength(102);
    expect((await handle.done).truncated).toBe(true);
  });

  it('keeps the run alive when the listener of events throws', async () => {
    const handle = start({
      onEvent: () => {
        throw new Error('listener bug');
      },
    });
    worker.send({ type: 'events', events: [logEvent(0)], truncated: false });
    worker.send({
      type: 'done',
      result: { preview: '1', value: 1 },
      durationMs: 1,
      truncated: false,
    });
    expect((await handle.done).status).toBe('ok');
  });

  it('ends the run with an error when the worker fails to load', async () => {
    const handle = start();
    worker.onerror?.({ message: 'The script was blocked.' });
    expect(await handle.done).toMatchObject({
      status: 'error',
      error: 'The script was blocked.',
    });
  });

  it('ends the run with an error when a message cannot be read', async () => {
    const handle = start();
    worker.onmessageerror?.();
    expect((await handle.done).status).toBe('error');
  });
});

describe('WorkerRuntime start errors', () => {
  it('returns transpile-failed when the bundle cannot be transpiled', () => {
    const runtime = new WorkerRuntime(() => worker);
    const started = runtime.execute({
      bundleTs: null as unknown as string,
      entryIsAsync: false,
      onEvent: () => {},
    });
    expect(started.ok).toBe(false);
    if (!started.ok) expect(started.error.kind).toBe('transpile-failed');
    expect(worker.received).toEqual([]);
  });

  it('returns worker-failed when the browser cannot start a worker', () => {
    const runtime = new WorkerRuntime(() => {
      throw new Error('No workers here.');
    });
    const started = runtime.execute({
      bundleTs: 'function main() {}',
      entryIsAsync: false,
      onEvent: () => {},
    });
    expect(started.ok).toBe(false);
    if (!started.ok) {
      expect(started.error.kind).toBe('worker-failed');
      expect(started.error.message).toBe('No workers here.');
    }
  });
});
