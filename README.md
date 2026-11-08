# CodeBlocks

A **visual dataflow programming tool**: the flow diagram *is* the program.
Build typed dataflow graphs on an infinite canvas; the graph compiles
one-way to TypeScript files and runs in a sandboxed Web Worker, right in
the browser.

- **Dataflow, not control flow** — nodes are typed operations with ports;
  edges mean "this value flows into that input". Every function body is a
  pure DAG.
- **Real TypeScript types** — the embedded `typescript` compiler decides
  every port type and whether an edge is allowed (assignability).
- **Nested reusable definitions** — Figma-style components: define a
  function as a subgraph once, drop instances anywhere, drill in with the
  magnifier, edit-the-definition-updates-all-instances.
- **Branching, iteration & recursion stay functional** — `select` evaluates
  only the taken branch; `map`/`filter`/`reduce` take function references;
  a definition may call itself (see the Fibonacci example under *Examples*).
  No loop-back edges between nodes, ever — repetition lives in the call
  graph, not in a body.
- **Debugger & replay** — every port's value is inspectable after a run;
  replay a recorded run and watch the camera zoom into nested definitions
  while the generated code highlights in lockstep.
- **Run history** — persisted in IndexedDB (capped, with pinning).
- **Export** — download the generated TS project as a zip.

## Develop

```bash
npm install
npm run dev      # vite dev server
npm test         # engine unit tests (vitest)
npm run check    # svelte-check for the app, tsc for packages/core
npm run check:all  # all checks: types, lint, imports, format, spell, unused code, tests, size
npm run spell    # spell check with the glossary terms
npm run build    # production build
```

## Architecture

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). The words of the domain
are in [GLOSSARY.md](GLOSSARY.md). Each folder is one bounded context with one
public `index.ts` (see [ADR 0003](docs/adr/0003-bounded-contexts.md)).
Infrastructure is behind service ports and `adapters/` folders
(see [ADR 0005](docs/adr/0005-ports-and-adapters.md)).
The engine is the npm workspace package `@codeblocks/core` in `packages/core`.
It has no UI code. The editor app in `src/` imports it through the subpaths
of its `exports` map (see [ADR 0008](docs/adr/0008-core-package.md)):

```
packages/core/src/modeling     — Modeling: project, definitions, bodies, graph rules, contracts
packages/core/src/compilation  — Compilation: codegen (graph → TS), adapters (embedded tsc, zip export)
packages/core/src/execution    — Execution: tracing, limits; adapters (Web Worker, IndexedDB)
packages/core/src/library      — Library: built-in node definitions (the everyday vocabulary)
src/editor                     — Editor: store (Svelte 5 runes), orchestrator, canvas, panels, replay
```
