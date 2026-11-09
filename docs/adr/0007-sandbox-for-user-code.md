# 7. Sandbox for the code of the user

Status: superseded by ADR 0009. Codemap never runs the code of the code base that it reads.

## Context

A run executes code that the user wrote or imported. This code is TypeScript in code definitions.
It can also come from a project file of another person.
The code runs in a Web Worker. The library has effect blocks, and `fetchJson` and `fetchText` call `fetch`.
Before this decision, the Worker had a time limit and a cancel, but it had no other rule.
The code of the user could read the run history in IndexedDB, open a web socket,
start more workers, send forged messages to the main thread, and load script from any site.
No Content Security Policy (CSP) existed.

## Decision

### What already existed

- The main thread owns the time limit. A timer ends the run with the status `timeout` and calls `worker.terminate()`.
  A busy loop cannot block this, because the Worker is a separate thread.
- `RunHandle.cancel()` ends the run with the status `cancelled` and calls `worker.terminate()`.
  The Toolbar has a Cancel button that calls the action `cancelRun`.
- Each run gets a new Worker. The runtime never reuses a Worker.
- The trace stops recording after `maxEvents` (10,000). The call depth has a cap (`DEFAULT_MAX_DEPTH`, 500).

### What this decision adds

1. **Limits for the time limit.** `clampTimeout` keeps the time limit between 100 ms and 60,000 ms.
   The default stays 10,000 ms (`DEFAULT_TIMEOUT_MS`). A value that is not a number gives the default.
2. **A cap on events at the main thread.** The main thread passes at most `maxEvents + 100` events to the listener.
   A Worker that sends more events cannot flood the main thread. The run is marked as truncated.
3. **Validation of each Worker message** (ADR 0006). A message that does not match its schema ends the run with the status `error`.
   A message that the browser cannot read (`messageerror`) does the same.
4. **A lock-down of the Worker globals** (`worker-entry.ts`, `sandbox-policy.ts`).
   Before the code of the user runs, the Worker keeps the functions it needs (`postMessage`, `fetch`).
   Then it removes `indexedDB`, `IDBFactory`, `caches`, `importScripts`, `WebSocket`, `EventSource`,
   `XMLHttpRequest`, `Worker`, `SharedWorker`, `BroadcastChannel`, `postMessage` and `close`.
   It removes them from the global object and from each object in its prototype chain.
   The code of the user cannot reach the run history, send a forged message, or stop the Worker.
5. **A guarded `fetch`** (see below).
6. **A Content Security Policy for the page and for the Worker.**

The lock-down is a second line of defense. The Worker itself is the main boundary:
it has no DOM, no cookies and no `localStorage`, and the main thread can terminate it at any time.
The code of the user can still allocate memory without limit and use one CPU thread until the time limit.
A browser does not give a way to limit the memory of a Worker.

### Decision on `fetch`

The library blocks `fetchJson` and `fetchText` call `fetch`. No example project uses them.
We chose the most strict rule that keeps these blocks working:

- `fetch` works for absolute `https:` URLs only. It sends no cookies and no referrer.
- A relative URL, `http:`, `ws:`, `data:` and `file:` are blocked, with a clear error message.
- Any `https:` server is allowed. We cannot know which servers a user wants to call.
- The code of the user cannot replace `fetch`.

Two layers enforce the rule. The guarded `fetch` in the Worker returns an error message that the user can read.
The CSP of the Worker (`connect-src https:`) enforces the same rule in the browser.

The rule is in one file, `packages/core/src/execution/sandbox-policy.ts`. The CSP builder reads the same values.
**To change the decision in review:**

- To allow only some servers, set `FETCH_ORIGINS` to a list, for example `['https://api.example.com']`.
  The CSP then lists these origins in `connect-src`.
- To forbid `fetch`, set `FETCH_PROTOCOLS` to an empty list. The CSP then sets `connect-src 'none'`.
  The blocks `fetchJson` and `fetchText` then fail with the error `The sandbox does not allow fetch.`

### Content Security Policy

The exact policies are built in `csp.ts`.

**Page** (a `<meta http-equiv="Content-Security-Policy">` tag, added to `index.html` by the Vite plugin):

```
default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline';
img-src 'self'; font-src 'self'; connect-src 'self'; worker-src 'self';
base-uri 'none'; form-action 'none'; object-src 'none'
```

In development, `connect-src` is `'self' ws://localhost:* ws://127.0.0.1:*`, for the hot reload of Vite.

**Worker** (an HTTP header on the Worker script):

```
default-src 'none'; script-src 'self' 'unsafe-eval'; connect-src https:; base-uri 'none'
```

#### What we measured

We did not guess the values. We removed one source at a time and used the app in a browser:

| Removed source | Result |
|---|---|
| `'unsafe-eval'` from the Worker policy | The run fails: "Evaluating a string as JavaScript violates the following Content Security Policy directive". The runtime builds the program with the `AsyncFunction` constructor, so the Worker needs it. |
| `'wasm-unsafe-eval'` from the page policy | The Code tab shows no highlight: the WebAssembly engine of shiki is blocked (`wasm-eval`). |
| `'unsafe-inline'` from `style-src` | Development: 30 blocked inline styles and a broken layout. Production build: 1 blocked inline style (`sha256-tcbDxjMo…`). We keep it for both. |
| `data:` from `img-src` and `font-src` | No violation in the whole app (canvas, panels, code pane, runs, export). We left it out. |

With the final policies, we checked a run, the Code tab, the Runs tab (IndexedDB) and the export.
The page reported no CSP violation in the development server and in `vite preview`.
A test in the browser confirmed that the Worker cannot load script from another site
(`import()` from a CDN is blocked by `script-src`), and that `eval` still works.

#### How the policies reach the browser

- The page policy is in a `<meta>` tag, so it needs no setting of the host.
  A `<meta>` tag cannot set `frame-ancestors`. A host that sends headers should add `frame-ancestors 'none'`.
- A `<meta>` tag does not apply to a Worker. The Worker policy must be an HTTP header on the Worker script.
  The Vite plugin in `csp.ts` sends this header in the dev server and in `vite preview`.
- **A static host must send the Worker policy as a header for `assets/worker-entry-*.js`.**
  Without the header, the Worker runs with no CSP, and the guarded `fetch` and the lock-down are the only rules.
  A host must not send the page policy on this file: the page policy blocks `eval`, and the runtime would fail.

## Consequences

- `package.json` needs no new dependency for the sandbox.
- A change to the `fetch` rule, the time limit range or the blocked globals is a change of `packages/core/src/execution/sandbox-policy.ts`.
- A new global that the Worker must hide is one more name in `BLOCKED_WORKER_GLOBALS`.
- `'unsafe-eval'` in the Worker is a known cost. The code of the user must run, and the Worker has no other way to build a function from text.
- We checked the policies in one browser engine (Chromium). The policy directives are standard, but Firefox and Safari were not checked.
- We did not check the production host header, because the repository has no deployment.
