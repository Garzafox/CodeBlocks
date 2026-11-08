import { describe, expect, it } from 'vitest';
import { isWorkerRequest, pagePolicy, workerPolicy } from './csp';

const directive = (policy: string, name: string): string | undefined =>
  policy
    .split('; ')
    .find((part) => part.startsWith(`${name} `))
    ?.slice(name.length + 1);

describe('workerPolicy', () => {
  const policy = workerPolicy();

  it('allows eval, because the runtime builds the program with AsyncFunction', () => {
    expect(directive(policy, 'script-src')).toBe("'self' 'unsafe-eval'");
  });

  it('allows fetch to https servers only, as the sandbox policy says', () => {
    expect(directive(policy, 'connect-src')).toBe('https:');
  });

  it('blocks everything else', () => {
    expect(directive(policy, 'default-src')).toBe("'none'");
  });
});

describe('pagePolicy', () => {
  it('does not allow eval or inline script', () => {
    for (const dev of [true, false]) {
      const script = directive(pagePolicy(dev), 'script-src');
      expect(script).toBe("'self' 'wasm-unsafe-eval'");
      expect(script?.split(' ')).not.toContain("'unsafe-eval'");
      expect(script?.split(' ')).not.toContain("'unsafe-inline'");
    }
  });

  it('allows only this site to run a worker', () => {
    expect(directive(pagePolicy(false), 'worker-src')).toBe("'self'");
  });

  it('allows the web socket of the dev server only in development', () => {
    expect(directive(pagePolicy(true), 'connect-src')).toContain('ws://localhost:*');
    expect(directive(pagePolicy(false), 'connect-src')).toBe("'self'");
  });

  it('forbids plugins, forms and a changed base URL', () => {
    const policy = pagePolicy(false);
    expect(directive(policy, 'object-src')).toBe("'none'");
    expect(directive(policy, 'form-action')).toBe("'none'");
    expect(directive(policy, 'base-uri')).toBe("'none'");
  });
});

describe('isWorkerRequest', () => {
  it.each([
    '/assets/worker-entry-abc123.js',
    '/src/execution/adapters/worker-entry.ts?worker_file&type=module',
    '/x.ts?foo=1&worker_file&type=module',
  ])('recognizes %s', (url) => {
    expect(isWorkerRequest(url)).toBe(true);
  });

  it.each(['/', '/assets/index-abc.js', '/src/main.ts', undefined])(
    'does not recognize %s',
    (url) => {
      expect(isWorkerRequest(url)).toBe(false);
    },
  );
});
