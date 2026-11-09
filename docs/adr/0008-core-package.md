# 8. The engine is the package @codeblocks/core

Status: accepted. Amends ADR 0003, 0005 and 0006: the paths of the engine folders changed. Amended by ADR 0009: the package becomes `@codemap/core`, with the Codemap contexts.

## Context

The engine has four contexts (Modeling, Compilation, Execution and Library), the schemas and the test helpers.
They do not use Svelte. ADR 0003 and ADR 0005 forbid it, and dependency-cruiser and ESLint check the rule.
But the engine and the Editor were folders of one app. A tool checked the rule, and the layout did not enforce it.
A new file could break the rule until the next lint run.
Nobody could use the engine without the UI: no other app, no script, no server test.

## Decision

1. **Use npm workspaces.** The root `package.json` has `"workspaces": ["packages/*"]`.
   The editor app stays at the repo root. Vite, size-limit and the app configs stay where they are.
2. **Create `packages/core`.** The package name is `@codeblocks/core`. It is `"private": true`.
   It holds `modeling`, `compilation`, `execution`, `library`, `schemas` and `testing`, in `packages/core/src/`.
   `git mv` moved the files, so the history follows them.
3. **Do not publish and do not build.** The `exports` map points to the TypeScript source.
   Vite and Vitest read the source. There is no `dist/` folder for the package.
4. **The public API is the `exports` map.** There is one subpath for each bounded context.
   There are adapter subpaths for the composition root. The test helpers have the subpath `./testing`.
   Each subpath maps to the existing `index.ts`. Nothing outside the package may import a file that the map does not list.
5. **Move the engine dependencies.** `typescript`, `fflate` and `valibot` are dependencies of the package.
   The root keeps `svelte`, `@xyflow/svelte` and `shiki`. It depends on `@codeblocks/core` with `"*"`.
6. **The package has its own `tsconfig.json`.** It has no Svelte types.
   It keeps the `DOM` and `WebWorker` libs, because the adapters use the browser APIs.
   `npm run check` runs `svelte-check` for the app and `tsc` for the package.
7. **Enforce the boundary with rules.** All the rules of ADR 0003, 0005 and 0006 work at the new paths.
   We added three rules to `.dependency-cruiser.cjs`:
   - `core-no-app`: a file under `packages/core` must not import the root `src/`.
   - `app-imports-core-through-exports`: the app imports the package only through the package name.
     A relative path into `packages/core` is an error.
   - `not-to-unresolvable`: an import that the `exports` map does not list cannot resolve, and it is an error.
   The rule `domain-no-svelte` now covers all files under `packages/core`.

### The exports map

| Subpath | File |
|---|---|
| `./modeling` | `src/modeling/index.ts` |
| `./compilation` | `src/compilation/index.ts` |
| `./compilation/adapters` | `src/compilation/adapters/index.ts` |
| `./execution` | `src/execution/index.ts` |
| `./execution/adapters` | `src/execution/adapters/index.ts` |
| `./execution/sandbox-policy` | `src/execution/sandbox-policy.ts` |
| `./library` | `src/library/index.ts` |
| `./schemas` | `src/schemas/index.ts` |
| `./testing` | `src/testing/index.ts` |

### Changes that the move forced

These changes are the smallest ones that work.

1. **Two more subpaths.** `./schemas` is there because the Editor adapters parse stored data with the schemas (ADR 0006).
   `./execution/sandbox-policy` is there because `csp.ts` reads the fetch rule of the sandbox policy (ADR 0007).
   We did not add these values to `execution/index.ts`, so the public interface of Execution does not change.
2. **The fakes of the Editor ports left the package.** `InMemoryProjectStorage`, `InMemoryPreferenceStore`
   and `InMemoryFileDownloader` implement ports from `src/editor/ports.ts`.
   The package must not import the Editor, so these three fakes and their contract tests (`ProjectStorage`, `PreferenceStore`)
   moved to `src/editor/testing`. The rule of ADR 0005 stays true: a port that only the Editor uses lives in the Editor.
   The contract of `ProjectExporter` stays in the package, in `testing/contracts/exporter.contract.ts`.
   The types `ProjectStorage`, `PreferenceStore` and `FileDownloader` are no longer exported from `src/editor/index.ts`.
   Nothing outside the Editor used them.
3. **dependency-cruiser resolves the `exports` map.** The option `enhancedResolveOptions` has `exportsFields: ['exports']`.
   Without it, the tool cannot resolve the subpaths.
4. **The TypeScript lib files.** `compilation/adapters/tsc-libs.ts` reads `/node_modules/typescript/lib/lib.*.d.ts` with `import.meta.glob`.
   The path is relative to the Vite root, and npm hoists `typescript` to the root `node_modules`. The code did not change.
   If a package manager stops hoisting `typescript`, change the glob.
5. **The Web Worker.** `worker-runtime.ts` creates the Worker with `new URL('./worker-entry.ts', import.meta.url)`.
   This still works in the package. The build emits `dist/assets/worker-entry-*.js`, as before.
6. **Tool configuration.** Vite coverage paths, `knip.json` (one entry per workspace), ESLint file globs
   and the `depcruise` script use the new paths. The thresholds of coverage did not change.

## Consequences

- The layout enforces the rule "the engine has no UI code". The package has no dependency on Svelte, `@xyflow/svelte` or `shiki`.
- A script, a server test or another app can import `@codeblocks/core/modeling`, `/compilation` and the other subpaths.
- A new public file needs a new line in the `exports` map. This is a deliberate step.
- A new engine dependency goes in `packages/core/package.json`. A new UI dependency goes in the root `package.json`.
- The root `package-lock.json` covers both packages.
- We do not publish or build the package. If a second consumer needs a compiled package, add a build step and change the `exports` map.
- ADR 0003, 0004, 0005, 0006 and 0007 now show the new paths (`packages/core/src/...`). Their decisions did not change.
