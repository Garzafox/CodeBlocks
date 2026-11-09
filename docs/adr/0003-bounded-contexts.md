# 3. Bounded contexts and their dependencies

Status: superseded by ADR 0009. Earlier amended by ADR 0005: the composition root `src/main.ts` also imports the `adapters/index.ts` files. ADR 0009 replaces the contexts and keeps the method of enforcement.

## Context

The code had two big folders: `src/core` and `src/engine`.
`src/core` held the model, but also the Svelte store, which owns reactive state.
The domain rules therefore depended on Svelte.
Any module could import any other module. No tool checked the direction of the imports.

## Decision

We split the code into five bounded contexts. Each context is one folder with one public `index.ts`.
Other contexts import only this file.

| Context | Folder | Responsibility | Public `index.ts` exports |
|---|---|---|---|
| Modeling | `packages/core/src/modeling` | Project, definitions, bodies, graph rules, shared contracts | Types, contracts, ids, ports, graph rules, seed and example projects, serialization |
| Compilation | `packages/core/src/compilation` | Graph to TypeScript, types for ports and edges, zip export | `codegen` |
| Execution | `packages/core/src/execution` | Run, trace, run history | limits (ADR 0005 moved the implementations to `adapters/`) |
| Library | `packages/core/src/library` | Built-in definitions | `libraryDefinitions`, `libraryById` |
| Editor | `src/editor` | Canvas, panels, replay, store, orchestrator | `AppShell`, `initOrchestrator` |

The root file `src/main.ts` imports only the Editor and the `adapters/index.ts` files (ADR 0005).

### Allowed dependencies

- Compilation, Execution and Library depend on Modeling.
- Editor depends on all the other contexts.
- Modeling depends on no other context.
- No other dependency is allowed. For example, Execution does not import Compilation.

### Enforcement

- `dependency-cruiser` checks the rules (`.dependency-cruiser.cjs`). It runs in `npm run check:all`.
- A rule per context fails when code outside the context imports a file other than `index.ts`.
- A rule fails when Modeling, Compilation, Execution or Library imports Svelte.
- ESLint bans Svelte runes in Modeling, Compilation, Execution and Library.
  The old exception for `project.svelte.ts` is gone, because the store now lives in the Editor.

### Decisions on the border

- **The store moves to the Editor** (`src/editor/store.svelte.ts`). It is reactive UI state, not a domain object.
  This lets Modeling stay free of Svelte and runes.
- **The shared contracts stay in Modeling** (`packages/core/src/modeling/contracts.ts`). They are types only.
  A run record holds generated files and a span map. This is a Compilation output stored by Execution.
  Execution cannot import Compilation, so both contexts take the types from Modeling.
- **`AppActions` moves to the Editor** (`src/editor/ui/app-actions.ts`). It holds code (a registry), not only types.
- **The zip export is part of Compilation.** It packs generated files into a zip (`adapters/fflate-project-exporter.ts`).
- **Test files may import the Library** as test data. The rules ignore `*.test.ts` files for the "Modeling only" check.
  Test code is not shipped.
- **`"sideEffects"` in `package.json`.** The Modeling `index.ts` re-exports modules that import the TypeScript compiler.
  Without this setting, the worker bundle grew from 3 kB to 1 MB. Only CSS and Svelte files have side effects.

## Consequences

- A change of a context border is a change of this ADR.
- A new shared type goes into Modeling, or the dependency table needs a new decision.
- `packages/core/src/modeling/contracts.ts` holds types of two other contexts. This is a known compromise.
  A later decision can move these types to a separate shared package.
