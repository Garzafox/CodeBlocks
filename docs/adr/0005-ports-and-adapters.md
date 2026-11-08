# 5. Ports and adapters for infrastructure

Status: accepted

## Context

The code uses infrastructure: a Web Worker, IndexedDB, `localStorage`, the `typescript` compiler and `fflate`.
Future projects will add external services, for example Stripe, Resend, OpenRouter, PostHog and Better Auth.
Before this decision, any module could import these libraries.
Library types and library errors could reach the domain and the UI.
The contracts of `packages/core/src/modeling/contracts.ts` existed, but no rule forced the code to use them.

In this ADR, a **service port** is an interface that the domain uses to reach infrastructure.
It is not a node port (see `GLOSSARY.md`). An **adapter** implements a service port with one technology.

## Decision

### Service ports

| Service port | Defined in | Real adapter | Fake |
|---|---|---|---|
| `Codegen` | `packages/core/src/modeling/contracts.ts` | `codegen` (pure code, see below) | none |
| `TypeService` | `packages/core/src/modeling/contracts.ts` | `TscTypeService` in `packages/core/src/compilation/adapters` | `FakeTypeService` |
| `ProjectExporter` | `packages/core/src/modeling/contracts.ts` | `FflateProjectExporter` in `packages/core/src/compilation/adapters` | `InMemoryProjectExporter` |
| `Runtime` | `packages/core/src/modeling/contracts.ts` | `WorkerRuntime` in `packages/core/src/execution/adapters` | `FakeRuntime` |
| `RunHistory` | `packages/core/src/modeling/contracts.ts` | `IndexedDbRunHistory` in `packages/core/src/execution/adapters` | `InMemoryRunHistory` |
| `ProjectStorage` | `src/editor/ports.ts` | `LocalStorageProjectStorage` in `src/editor/adapters` | `InMemoryProjectStorage` |
| `FileDownloader` | `src/editor/ports.ts` | `BrowserFileDownloader` in `src/editor/adapters` | `InMemoryFileDownloader` |
| `PreferenceStore` | `src/editor/ports.ts` | `LocalStoragePreferenceStore` in `src/editor/adapters` | `InMemoryPreferenceStore` |

`Codegen` is a pure function of the project. It has no infrastructure.
We keep it as a service port so that the Editor can test the orchestrator without the real code generator.
It has no separate adapter. The function `codegen` is the real implementation.
It has no fake, because a fake would only repeat the contract of a pure function. This is a change from issue 3.

The fakes of the ports in Modeling are in `packages/core/src/testing/fakes`.
The fakes of the Editor ports are in `src/editor/testing`, because the package must not import the Editor (ADR 0008).
Each fake has a shared contract test (`packages/core/src/testing/contracts` or `src/editor/testing`). The real adapter and the fake both pass it.
This keeps the fake true to the real behavior.

### Where the service ports live

Issue 3 says: keep each port in the context that uses it.
Only the Editor uses `TypeService`, `ProjectExporter`, `Runtime` and `RunHistory`.
But a context cannot import the Editor (ADR 0003), and the adapters live in Compilation and Execution.
An adapter must see the interface it implements.
The types in these ports also occur in `RunRecord`, which holds Compilation output and is stored by Execution.
ADR 0003 already keeps these shared types in Modeling.

Decision:

1. A service port that an adapter in another context implements stays in `packages/core/src/modeling/contracts.ts`.
2. A service port that only the Editor uses, and that only an Editor adapter implements, lives in `src/editor/ports.ts`.
3. A port uses domain terms only. It never uses a library type.
4. Each port function returns a `Result` (see ADR 0006).

### Adapters

1. Each context may have one folder `adapters/` at its root.
2. An adapter is named after its technology: `IndexedDbRunHistory`, `WorkerRuntime`, `TscTypeService`.
3. Each `adapters/` folder has an `index.ts`. This file is the second public file of the context.
   Only the composition root imports it.
4. An adapter catches the errors of its library and returns a `Result` with an error value of the port.

### One composition root

`src/main.ts` is the only file that creates adapters.
It builds the object `AppPorts` and gives it to the Editor with `mountEditor`.
The Editor, the orchestrator and all other code receive their service ports from `AppPorts`.
The rule `adapters-only-from-composition-root` in `.dependency-cruiser.cjs` fails when another file imports an `adapters/` folder.
Test files may import adapters to test them.

### Import rules

| Library or global | Allowed in | Rule |
|---|---|---|
| `typescript`, `fflate` | `adapters/` folders | ESLint `no-restricted-imports`, dependency-cruiser `infrastructure-only-in-adapters` |
| `indexedDB`, `localStorage`, `new Worker` | `adapters/` folders | ESLint `no-restricted-globals` and `no-restricted-syntax` |
| `@xyflow/svelte`, `shiki`, `svelte` | `src/editor` | ESLint `no-restricted-imports`, dependency-cruiser `ui-libraries-only-in-editor` |
| `valibot` | `adapters/` folders and `packages/core/src/schemas` | ESLint `no-restricted-imports`, dependency-cruiser `schema-library-only-in-adapters` (ADR 0006) |

Test files may import `typescript` and `fflate` to check results. They are not shipped.

One known exception: `packages/core/src/modeling/ports.ts` reads the signature of a code definition with the TypeScript parser.
The parser is in `packages/core/src/modeling/adapters/typescript-signature.ts`.
The function is pure and synchronous, and all graph commands call it. To inject it, we would need a global registry.
We keep the direct import and name it in the dependency-cruiser rule.
A later decision can make it a service port.

### How to add a new SDK

Use these steps for each new external SDK, for example `stripe`, `resend` or `posthog-js`.
The same pull request makes all of them.

1. Define a service port with domain terms. Put it in `packages/core/src/modeling/contracts.ts` or in `src/editor/ports.ts`.
2. Add the package name to `infrastructurePackages` in `eslint.config.js`.
3. Add the package name to the rule `infrastructure-only-in-adapters` in `.dependency-cruiser.cjs`.
4. Write the adapter in an `adapters/` folder. Catch the library errors and return a `Result`.
5. Write the fake in `packages/core/src/testing/fakes` and add it to the contract test.
6. Create the adapter in `src/main.ts` and add it to `AppPorts`.

### Tests

1. Tests of the domain and of the contexts use the fakes.
2. Only tests of an adapter use the real technology. `fake-indexeddb` counts as the real technology for IndexedDB.
3. The orchestrator test uses the fakes for all service ports.

## Consequences

- A change of a library touches one adapter, one fake and `src/main.ts`.
- `src/main.ts` now imports the `adapters/` folders of three contexts. ADR 0003 said the root files import only the Editor.
  This ADR changes that sentence: the composition root also imports the `adapters/index.ts` files.
- `App.svelte` moves into the Editor, because only the Editor may import `svelte`.
  The Editor exports `mountEditor` for `src/main.ts`.
- The word "port" now has two meanings. `GLOSSARY.md` defines "service port" and keeps "port" for the node port.
