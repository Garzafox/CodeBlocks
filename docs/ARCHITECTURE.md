# Codemap: architecture

Codemap is a CLI and a browser viewer for the structure of a TypeScript code base.
[ADR 0009](adr/0009-convert-to-codemap.md) sets the contexts and the packages.
`GLOSSARY.md` defines the words.

## Packages

The code has two parts (ADR 0008):

- `packages/core` is the npm workspace package `@codeblocks/core`. It holds the
  Schema, Analysis and Comparison contexts. It has no Svelte code and no UI library.
- The root `src/` is the browser app. It holds the Editor context and the
  composition root `src/main.ts`.

The app imports the package only through the subpaths of its `exports` map.
The `exports` map points to the TypeScript source. The package has no build step.

| Subpath | File |
|---|---|
| `@codeblocks/core/schema` | `packages/core/src/schema/index.ts` |
| `@codeblocks/core/analysis` | `packages/core/src/analysis/index.ts` |
| `@codeblocks/core/analysis/adapters` | `packages/core/src/analysis/adapters/index.ts` |
| `@codeblocks/core/comparison` | `packages/core/src/comparison/index.ts` |

ADR 0009 plans the rename to `@codemap/core`.

## Contexts

Each context is one folder with one public `index.ts`. Other contexts import only that file.

| Context | Folder | Imports |
|---|---|---|
| Schema | `packages/core/src/schema` | nothing |
| Analysis | `packages/core/src/analysis` | Schema |
| Comparison | `packages/core/src/comparison` | Analysis, Schema |
| Editor | `src/editor` | nothing yet |

`.dependency-cruiser.cjs` enforces these rules.
The Findings context, the extractors and the CLI come with later issues of #17.

## The Editor shell

The Editor is the shell of the viewer. The viewer (#22) fills it with a snapshot and a diff.

| Part | File |
|---|---|
| Layout | `src/editor/ui/chrome/AppShell.svelte` |
| Canvas (`@xyflow/svelte`) | `src/editor/ui/canvas/FlowCanvas.svelte` |
| Camera facade | `src/editor/ui/canvas/camera.ts` |
| Code panel (shiki) | `src/editor/ui/panels/CodePane.svelte` |
| Theme tokens | `src/theme.css` |

## Rules

- Only an `adapters/` folder imports `typescript` (ADR 0005).
- Only `packages/core/src/schema` imports `valibot` (ADR 0006).
- Only the Editor imports `svelte`, `@xyflow/svelte` or `shiki`.
- Only `src/main.ts` creates adapters.
- A function in a context returns a `Result`. It does not throw (ADR 0006).
