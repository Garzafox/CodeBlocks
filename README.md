# Codemap

Codemap shows the structure of a TypeScript code base. It answers three questions:

1. **Diff:** what changed in the structure between two git refs?
2. **Findings:** where does the structure have problems?
3. **Map:** how do the parts connect across the client and the server?

The repo was called CodeBlocks, a visual dataflow authoring tool.
[ADR 0009](docs/adr/0009-convert-to-codemap.md) describes the change.
The authoring code is at the git tag `codeblocks-authoring-final`.

The repo is in transition. The core (schema, analysis, comparison) is ready.
The browser app is an empty shell: a canvas, a code panel and a theme.
The viewer (#22) fills it.

## Develop

```bash
npm install
npm run dev        # vite dev server: the empty viewer shell
npm test           # unit tests (vitest)
npm run check      # svelte-check for the app, tsc for packages/core
npm run check:all  # all checks: types, lint, imports, format, spell, unused code, tests, size
npm run spell      # spell check with the glossary terms
npm run build      # production build
```

## Architecture

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). The words of the domain
are in [GLOSSARY.md](GLOSSARY.md). Each folder is one bounded context with one
public `index.ts` (see [ADR 0009](docs/adr/0009-convert-to-codemap.md)).
Infrastructure is behind service ports and `adapters/` folders
(see [ADR 0005](docs/adr/0005-ports-and-adapters.md)).
The core is the npm workspace package `@codeblocks/core` in `packages/core`.
It has no UI code (see [ADR 0008](docs/adr/0008-core-package.md)):

```
packages/core/src/schema      — Schema: the versioned JSON types and their validators
packages/core/src/analysis    — Analysis: snapshot, area config, area map; adapters (git, TypeScript)
packages/core/src/comparison  — Comparison: identity, moves, shims, diff
src/editor                    — Editor: the shell of the viewer (canvas, code panel, camera)
```
