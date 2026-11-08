# 6. Result errors, the ban on `throw` and validation at trust boundaries

Status: accepted

## Context

ADR 0004 gave the graph commands a `Result<T, DomainError>`. The rest of the code still threw exceptions.
`topoSort` threw on a cycle. The lib loader of the type service threw when it found no lib files.
The adapters let the errors of IndexedDB, the Worker and `localStorage` reach the caller.
The orchestrator caught them with `try`/`catch` and wrote them to the console.
One result was a bug: a failed `history.save` was logged, and the user lost the run without a message.

## Decision

### Result everywhere

1. A function that can fail returns `Result<T, E>`. We reuse the type of `packages/core/src/modeling/result.ts`.
2. The error `E` is a closed union with a `kind` or a `code`. It never is a library error.
3. A rejected command returns a `DomainError` (ADR 0004). `topoSort` returns it with the code `acyclic`.
4. A service port function returns an `AdapterError<K>` (`packages/core/src/modeling/errors.ts`). It has a `kind`, a `message` and a `cause`.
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
3. **Test files and `packages/core/src/testing`.** A test helper may throw to fail a test.

One narrow exception is in production code: `TraceRuntime.enterDef` in `packages/core/src/execution/runtime/trace-runtime.ts`.
The generated code of the user calls `enterDef`. The only way to stop that code at a depth limit is an exception.
The worker catches it and reports it as the error of the run.
The line has an `eslint-disable-next-line` comment with the reason.
The generated code does not change: each node is still its own `const`, and the output of `generate()` is byte-identical.

Library definitions are strings of user-visible code (for example `fetchJson` has a `throw` in its source text).
They are data, not source code of the app. The rule does not see them.

### Validation at trust boundaries

Data from outside the program is not trusted. A schema checks it before the code uses it.
The domain does not validate. Its types are already trusted.

| Boundary | Where | What the schema checks |
|---|---|---|
| Project in `localStorage` | `LocalStorageProjectStorage.load` | Shape (`parseProjectJson`), then the invariants of ADR 0004 |
| Imported project file | `parseProjectJson` (no import dialog exists yet) | Same |
| Run records in IndexedDB | `IndexedDbRunHistory.get` and `list` | The full record on `get`. The fields of a summary on `list` |
| Collapsed palette sections | `LocalStoragePreferenceStore` | A record from section title to boolean |
| Messages from the Worker | `WorkerRuntime` (`worker-schema.ts`) | Message type, trace events and value snapshots |

Rules:

1. The schemas are in `packages/core/src/schemas`. They depend on Modeling only. Only `adapters/` folders import `packages/core/src/schemas`.
   The rule `schemas-only-from-adapters` in `.dependency-cruiser.cjs` enforces this.
2. Only `adapters/` folders and `packages/core/src/schemas` import the schema library. ESLint and dependency-cruiser enforce this.
3. A parse function returns a `Result`. The adapter converts the error to its own error union (`invalid-record`)
   or to a `DomainError` with the code `invalid-project`.
4. The shape check runs before the invariants. `parseProjectJson` does both.
   The old loader in Modeling (`deserializeProject`) is gone, because Modeling does not validate.
5. A damaged run record does not appear in the history list. `get` returns `invalid-record` for it.
   The other runs stay usable.
6. A message from the Worker that does not match its schema ends the run with the status `error`.
   The Worker runs code of the user, so the main thread does not trust it.
7. The schemas are tolerant. A field that old saved data may lack gets a default value (`origin` is `user`).
   A key that the schema does not know is dropped when the value is read.
   Saved projects and saved runs from before this change still load. A test checks this.

### Choice of the schema library

We compared Valibot and Zod. We built the same schema with each library (a project with definitions,
bodies, nodes and edges, and the trace events and Worker messages) and bundled it with esbuild, minified:

| Library | Minified | Gzip |
|---|---|---|
| Valibot 1.5.0 | 7.2 kB | 2.4 kB |
| Zod 4.6.7 (classic) | 455 kB | 92.9 kB |
| Zod 4.6.7 (`zod/mini`) | 23.8 kB | 7.6 kB |

We chose Valibot, because its bundle is the smallest, and each function is tree-shakable.
In the app, the main bundle grew from 1647.90 kB to 1651.47 kB gzip (+3.6 kB, with the schemas and the adapter code).
The Worker bundle did not change (2.72 kB gzip), because the Worker does not import the schemas.

## Consequences

- A new port function returns a `Result`. The adapter test checks each error kind.
- The orchestrator has no `try`/`catch` around a port call. It reads the `Result`.
  One `try`/`catch` stays around code generation and edge check, because a bug in pure code must not stop the editor.
- A reader can find all places that throw with one search: the adapters, the UI and `enterDef`.
- A new adapter that reads data from outside adds a schema in `packages/core/src/schemas`, and a test with a damaged input.
