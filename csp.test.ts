import { describe, expect, it } from 'vitest';
import { pagePolicy } from './csp';

const directive = (policy: string, name: string): string | undefined =>
  policy
    .split('; ')
    .find((part) => part.startsWith(`${name} `))
    ?.slice(name.length + 1);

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
