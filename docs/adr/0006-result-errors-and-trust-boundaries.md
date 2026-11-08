# 6. Result errors and the ban on `throw`

Status: accepted

## Context

ADR 0004 gave the graph commands a `Result<T, DomainError>`. The rest of the code still threw exceptions.
`topoSort` threw on a cycle. The lib loader of the type service threw when it found no lib files.
The adapters let the errors of IndexedDB, the Worker and `localStorage` reach the caller.
The orchestrator caught them with `try`/`catch` and wrote them to the console.
One result was a bug: a failed `history.save` was logged, and the user lost the run without a message.

## Decision

### Result everywhere

1. A function that can fail returns `Result<T, E>`. We reuse the type of `src/modeling/result.ts`.
2. The error `E` is a closed union with a `kind` or a `code`. It never is a library error.
3. A rejected command returns a `DomainError` (ADR 0004). `topoSort` returns it with the code `acyclic`.
4. A service port function returns an `AdapterError<K>` (`src/modeling/errors.ts`). It has a `kind`, a `message` and a `cause`.
   The `cause` holds the original error for the log. The UI does not show it.
5. Each adapter catches the errors of its library and converts them. No library error leaves an adapter.

| Port | Error union | Kinds |
|---|---|---|
| `TypeService` | `TypeServiceError` | `libs-unavailable`, `failed` |
| `Runtime.execute` | `RuntimeError` | `transpile-failed`, `worker-failed` |
| `RunHistory` | `StorageError` | `unavailable`, `quota-exceeded`, `invalid-record`, `failed` |
| `ProjectStorage`, `PreferenceStore` | `StorageError` | same |
| `ProjectExporter` | `ExportError` | `zip-failed` |
| `FileDownloader` | `DownloadError` | `failed` |
| Graph commands, `topoSort`, `validateProject` | `DomainError` | the codes of ADR 0004 |

`Codegen` is total. It has no error value. A problem in the project becomes a `CodegenProblem` in the result.

A run that has started always ends with a `RunOutcome` and a status.
An error inside the user code is not an adapter error. It is a normal end of a run with the status `error`.

### What the Editor does with an error

The orchestrator turns each error into a `Notice` in the store. The console strip shows the notices.
A notice has a key. A later success with the same key clears it.
The app continues with its last good state:

- A failed type check keeps the last result.
- A failed project save keeps the project in memory and shows a message.
- A failed run save keeps the run in memory (`RunArchive`) and shows a message. This follows `spec/run.qnt` (ADR 0001).
- A failed edge check allows the edge. The type check after the change flags a bad edge.

### The ban on `throw`

The ESLint rule `no-restricted-syntax` with the selector `ThrowStatement` bans `throw` in `src/`.
Three places keep `throw`:

1. **`adapters/` folders.** An adapter may throw inside its own code, and it must catch the errors before it returns.
   Today no adapter needs `throw`.
2. **The Editor UI (`src/editor/ui`).** Svelte components and `getActions` may throw for a programmer error.
3. **Test files and `src/testing`.** A test helper may throw to fail a test.

One narrow exception is in production code: `TraceRuntime.enterDef` in `src/execution/runtime/trace-runtime.ts`.
The generated code of the user calls `enterDef`. The only way to stop that code at a depth limit is an exception.
The worker catches it and reports it as the error of the run.
The line has an `eslint-disable-next-line` comment with the reason.
The generated code does not change: each node is still its own `const`, and the output of `generate()` is byte-identical.

Library definitions are strings of user-visible code (for example `fetchJson` has a `throw` in its source text).
They are data, not source code of the app. The rule does not see them.

## Consequences

- A new port function returns a `Result`. The adapter test checks each error kind.
- The orchestrator has no `try`/`catch` around a port call. It reads the `Result`.
  One `try`/`catch` stays around code generation and edge check, because a bug in pure code must not stop the editor.
- A reader can find all places that throw with one search: the adapters, the UI and `enterDef`.
