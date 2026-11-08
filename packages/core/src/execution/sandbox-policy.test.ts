import { describe, expect, it, vi } from 'vitest';
import { guardedFetch } from './adapters/guarded-fetch';
import {
  BLOCKED_WORKER_GLOBALS,
  clampTimeout,
  fetchProblem,
  removeGlobals,
} from './sandbox-policy';

describe('clampTimeout', () => {
  it('keeps a value inside the range', () => {
    expect(clampTimeout(5000, 10_000)).toBe(5000);
  });
  it('raises a value that is too small and cuts a value that is too large', () => {
    expect(clampTimeout(0, 10_000)).toBe(100);
    expect(clampTimeout(-5, 10_000)).toBe(100);
    expect(clampTimeout(1e9, 10_000)).toBe(60_000);
  });
  it('uses the fallback for a value that is not a number', () => {
    expect(clampTimeout(Number.NaN, 7000)).toBe(7000);
    expect(clampTimeout(Number.POSITIVE_INFINITY, 7000)).toBe(7000);
  });
});

describe('fetchProblem', () => {
  it('allows an absolute https URL', () => {
    expect(fetchProblem('https://api.example.com/data.json')).toBeNull();
  });
  it.each([
    ['http://example.com/', 'protocols'],
    ['ws://example.com/', 'protocols'],
    ['data:text/plain,hi', 'protocols'],
    ['file:///etc/passwd', 'protocols'],
    ['/relative/path', 'absolute'],
    ['not a url', 'absolute'],
    ['', 'absolute'],
  ])('blocks %s', (url, reason) => {
    expect(fetchProblem(url)).toContain(reason);
  });
  it('blocks every URL when the list of protocols is empty', () => {
    expect(fetchProblem('https://example.com/', [])).toContain('does not allow fetch');
  });
  it('blocks a server that is not in the list of origins', () => {
    const origins = ['https://api.example.com'];
    expect(fetchProblem('https://api.example.com/x', ['https:'], origins)).toBeNull();
    expect(fetchProblem('https://evil.example.net/x', ['https:'], origins)).toContain(
      'evil.example.net',
    );
  });
});

describe('guardedFetch', () => {
  it('rejects a blocked URL and does not call fetch', async () => {
    const real = vi.fn();
    await expect(guardedFetch(real)('http://example.com/')).rejects.toThrow('protocols');
    expect(real).not.toHaveBeenCalled();
  });

  it('calls fetch without cookies and without a referrer for an allowed URL', async () => {
    const real = vi.fn(async () => new Response('ok'));
    await guardedFetch(real)('https://example.com/a', { credentials: 'include' });
    expect(real).toHaveBeenCalledWith('https://example.com/a', {
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    });
  });

  it('reads the URL of a URL object and of a request', async () => {
    const real = vi.fn(async () => new Response('ok'));
    const guarded = guardedFetch(real);
    await guarded(new URL('https://example.com/u'));
    await guarded(new Request('https://example.com/r'));
    await expect(guarded(new URL('http://example.com/u'))).rejects.toThrow();
    expect(real).toHaveBeenCalledTimes(2);
  });
});

describe('removeGlobals', () => {
  it('removes a name from the object and from its prototypes', () => {
    const base = { indexedDB: 1, keep: 2, close: () => {} };
    const scope = Object.create(base) as Record<string, unknown>;
    scope.postMessage = () => {};
    const removed = removeGlobals(scope, [
      'indexedDB',
      'postMessage',
      'close',
      'missing',
    ]);
    expect(removed.sort()).toEqual(['close', 'indexedDB', 'postMessage']);
    expect('indexedDB' in scope).toBe(false);
    expect('postMessage' in scope).toBe(false);
    expect(scope.keep).toBe(2);
  });

  it('leaves a name that it cannot configure', () => {
    const scope = {};
    Object.defineProperty(scope, 'close', { value: 1, configurable: false });
    expect(removeGlobals(scope, ['close'])).toEqual([]);
    expect('close' in scope).toBe(true);
  });

  it('blocks the names that give a way out of the sandbox', () => {
    for (const name of [
      'indexedDB',
      'postMessage',
      'importScripts',
      'WebSocket',
      'Worker',
    ]) {
      expect(BLOCKED_WORKER_GLOBALS).toContain(name);
    }
  });
});
