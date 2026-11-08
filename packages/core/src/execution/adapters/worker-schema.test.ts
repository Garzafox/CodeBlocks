import { describe, expect, it } from 'vitest';
import { parseWorkerMessage } from './worker-schema';

const done = {
  type: 'done',
  result: { preview: '1', value: 1 },
  durationMs: 3,
  truncated: false,
};

describe('parseWorkerMessage', () => {
  it('accepts the three messages that the worker sends', () => {
    expect(parseWorkerMessage({ type: 'events', events: [], truncated: false }).ok).toBe(
      true,
    );
    expect(parseWorkerMessage(done).ok).toBe(true);
    expect(
      parseWorkerMessage({ type: 'error', error: 'boom', durationMs: 1, truncated: true })
        .ok,
    ).toBe(true);
  });

  it.each([
    ['nothing', undefined],
    ['text', 'done'],
    ['an unknown type', { type: 'close' }],
    [
      'a done message without a result',
      { type: 'done', durationMs: 1, truncated: false },
    ],
    ['a duration that is not a number', { ...done, durationMs: '3' }],
    [
      'an events message with a bad event',
      { type: 'events', events: [{}], truncated: false },
    ],
    ['events that are not a list', { type: 'events', events: 5, truncated: false }],
  ])('rejects %s', (_name, message) => {
    expect(parseWorkerMessage(message).ok).toBe(false);
  });
});
