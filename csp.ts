/**
 * Content Security Policy for the page and for the Worker (ADR 0007).
 *
 * The page gets its policy from a `<meta>` tag that the Vite plugin adds to `index.html`.
 * A policy in a `<meta>` tag cannot set `frame-ancestors`, so a host that sends headers should add it.
 * The Worker needs a header, because a `<meta>` tag does not apply to a worker.
 * The Vite dev server and `vite preview` send this header for the worker script.
 * A static host must send the same header for the file `assets/worker-entry-*.js`.
 */

import type { Connect, Plugin } from 'vite';
import {
  FETCH_ORIGINS,
  FETCH_PROTOCOLS,
} from '@codeblocks/core/execution/sandbox-policy';

const SELF = "'self'";

/** The `connect-src` of the Worker. It follows the `fetch` rule of the sandbox policy. */
function workerConnectSources(): string[] {
  if (FETCH_PROTOCOLS.length === 0) return ["'none'"];
  if (FETCH_ORIGINS !== null) return [...FETCH_ORIGINS];
  return [...FETCH_PROTOCOLS];
}

function toHeader(directives: Record<string, string[]>): string {
  return Object.entries(directives)
    .map(([name, sources]) => `${name} ${sources.join(' ')}`)
    .join('; ');
}

/**
 * The policy of the Worker. The runtime builds the program of the user with the
 * `AsyncFunction` constructor, so the Worker needs `'unsafe-eval'`. The Worker has
 * no DOM, no cookies and no `localStorage`. It can load script only from this site.
 */
export function workerPolicy(): string {
  return toHeader({
    'default-src': ["'none'"],
    'script-src': [SELF, "'unsafe-eval'"],
    'connect-src': workerConnectSources(),
    'base-uri': ["'none'"],
  });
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

/** True for the request of the worker script, in the dev server and in the build. */
export function isWorkerRequest(url: string | undefined): boolean {
  if (!url) return false;
  const [path = '', query = ''] = url.split('?');
  return /worker-entry/.test(path) || /(^|&)worker_file(&|=|$)/.test(query);
}

export function cspPlugin(): Plugin {
  const sendWorkerPolicy: Connect.NextHandleFunction = (req, res, next) => {
    if (isWorkerRequest(req.url)) {
      res.setHeader('Content-Security-Policy', workerPolicy());
    }
    next();
  };
  return {
    name: 'codeblocks-csp',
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
    configureServer(server) {
      server.middlewares.use(sendWorkerPolicy);
    },
    configurePreviewServer(server) {
      server.middlewares.use(sendWorkerPolicy);
    },
  };
}
