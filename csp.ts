/**
 * The page gets its policy from a `<meta>` tag that the Vite plugin adds to `index.html`.
 * A policy in a `<meta>` tag cannot set `frame-ancestors`, so a host that sends headers should add it.
 */

import type { Plugin } from 'vite';

const SELF = "'self'";

function toHeader(directives: Record<string, string[]>): string {
  return Object.entries(directives)
    .map(([name, sources]) => `${name} ${sources.join(' ')}`)
    .join('; ');
}

/**
 * The policy of the page. The page has no `'unsafe-eval'` and no inline script.
 * `'wasm-unsafe-eval'` is for the WebAssembly engine of shiki.
 * `'unsafe-inline'` for style is for the style attributes that Svelte and @xyflow/svelte set.
 * The dev server also needs a web socket for hot reload.
 */
export function pagePolicy(dev: boolean): string {
  return toHeader({
    'default-src': ["'none'"],
    'script-src': [SELF, "'wasm-unsafe-eval'"],
    'style-src': [SELF, "'unsafe-inline'"],
    'img-src': [SELF],
    'font-src': [SELF],
    'connect-src': dev ? [SELF, 'ws://localhost:*', 'ws://127.0.0.1:*'] : [SELF],
    'worker-src': [SELF],
    'base-uri': ["'none'"],
    'form-action': ["'none'"],
    'object-src': ["'none'"],
  });
}

export function cspPlugin(): Plugin {
  return {
    name: 'codemap-csp',
    transformIndexHtml(_html, context) {
      return [
        {
          tag: 'meta',
          attrs: {
            'http-equiv': 'Content-Security-Policy',
            content: pagePolicy(context.server !== undefined),
          },
          injectTo: 'head-prepend',
        },
      ];
    },
  };
}
