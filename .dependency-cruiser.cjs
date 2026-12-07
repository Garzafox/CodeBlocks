/**
 * Import boundary rules.
 *
 * Why dependency-cruiser and not eslint-plugin-boundaries:
 * - It checks the whole import graph in one pass, so it finds cycles too.
 * - It reads the file system, so it sees real resolved paths and packages.
 * - It runs without ESLint, so the rules do not depend on the lint setup.
 *
 * The code lives in two places (ADR 0008):
 * - `packages/core/src/` is the package `@codeblocks/core`. It holds the Schema, Analysis and Comparison contexts.
 * - `src/` is the editor app. It holds the Editor context and the composition root.
 *
 * Run it with `npm run depcruise`.
 */

// Every source file, in the package and in the app.
const ALL = '^(src|packages/(core|convex|tanstack)/src)/';
// The adapters/ folders, in the package and in the app.
const ADAPTERS = '^(src|packages/core/src)/[^/]+/adapters/';

const CONTEXTS = ['schema', 'analysis', 'comparison'];
const OTHER_CONTEXTS = (allowed) => {
  const names = allowed.split('|');
  const others = CONTEXTS.filter((name) => !names.includes(name));
  return `^(packages/core/src/(${others.join('|')})/|src/)`;
};

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'no-circular',
      severity: 'error',
      comment: 'Modules must not import each other in a cycle.',
      from: {},
      to: { circular: true },
    },
    {
      name: 'not-to-unresolvable',
      severity: 'error',
      comment:
        'An import must resolve. An import of a file that the exports map of @codeblocks/core does not list cannot resolve.',
      from: {},
      to: { couldNotResolve: true },
    },
    {
      name: 'domain-no-svelte',
      severity: 'error',
      comment:
        'The package @codeblocks/core must work without Svelte. It must not import svelte or @xyflow/svelte.',
      from: { path: '^packages/(core|cli|convex|tanstack)/' },
      to: { path: '^node_modules/(svelte|@xyflow/svelte)/' },
    },
    {
      name: 'core-no-app',
      severity: 'error',
      comment: 'The package @codeblocks/core must not import the root src/ folder.',
      from: { path: '^packages/core/' },
      to: { path: '^src/' },
    },
    {
      name: 'core-no-cli',
      severity: 'error',
      comment: 'The package @codeblocks/core must not import the command line.',
      from: { path: '^packages/core/' },
      to: { path: '^packages/cli/' },
    },
    {
      name: 'cli-imports-core-through-exports',
      severity: 'error',
      comment:
        'The command line imports @codeblocks/core only through its package name and its exports map.',
      from: { path: '^packages/cli/' },
      to: { path: '^packages/core/', dependencyTypes: ['local'] },
    },
    {
      name: 'app-imports-core-through-exports',
      severity: 'error',
      comment:
        'The app imports @codeblocks/core only through its package name and its exports map. A relative path into packages/core is not allowed.',
      from: { path: '^src/' },
      to: { path: '^packages/core/', dependencyTypesNot: ['aliased-workspace'] },
    },
    // -----------------------------------------------------------------------
    // Ports and adapters (ADR 0005).
    // To add a new external SDK (for example stripe, resend or posthog-js):
    // 1. Add the package name to `infrastructure-only-in-adapters` below.
    // 2. Add the same name to `infrastructurePackages` in eslint.config.js.
    // 3. Write the adapter in an adapters/ folder, and create it in src/main.ts.
    // -----------------------------------------------------------------------
    {
      name: 'infrastructure-only-in-adapters',
      severity: 'error',
      comment:
        'Only an adapters/ folder imports typescript. An extractor package reads the program of the compiler, so it may import typescript. Test files may import them to check results.',
      from: {
        path: ALL,
        pathNot: ['/adapters/', '^packages/(convex|tanstack)/src/', '\\.test\\.ts$'],
      },
      to: { path: '^node_modules/(typescript)/' },
    },
    {
      name: 'ui-libraries-only-in-editor',
      severity: 'error',
      comment: 'Only the Editor imports svelte, @xyflow/svelte or shiki.',
      from: { path: ALL, pathNot: '^src/editor/' },
      to: { path: '^node_modules/(svelte|@xyflow/svelte|shiki)/' },
    },
    {
      name: 'adapters-only-from-composition-root',
      severity: 'error',
      comment:
        'Only src/main.ts creates adapters. Another file may import an adapters/ folder only for a test (ADR 0005).',
      from: {
        path: ALL,
        pathNot: ['^src/main\\.ts$', '\\.test\\.ts$', ADAPTERS],
      },
      to: { path: ADAPTERS },
    },
    {
      name: 'schema-library-only-in-schema',
      severity: 'error',
      comment:
        'Only packages/core/src/schema imports valibot. Domain code and the UI trust their types (ADR 0006). Test files may import it to check results.',
      from: { path: ALL, pathNot: ['^packages/core/src/schema/', '\\.test\\.ts$'] },
      to: { path: '^node_modules/valibot/' },
    },
    {
      name: 'adapters-do-not-use-other-adapters',
      severity: 'error',
      comment: 'An adapter does not import the adapters of another context.',
      from: { path: '^packages/core/src/([^/]+)/adapters/', pathNot: '\\.test\\.ts$' },
      to: { path: ADAPTERS, pathNot: '^packages/core/src/$1/adapters/' },
    },
    // -----------------------------------------------------------------------
    // Schema depends on nothing. Analysis depends on Schema.
    // Comparison depends on Analysis and Schema.
    // -----------------------------------------------------------------------
    {
      name: 'schema-depends-on-nothing',
      severity: 'error',
      comment: 'Schema must not import another context.',
      from: { path: '^packages/core/src/schema/', pathNot: '\\.test\\.ts$' },
      to: { path: OTHER_CONTEXTS('schema') },
    },
    {
      name: 'analysis-depends-on-schema-only',
      severity: 'error',
      comment: 'Analysis may import only Schema.',
      from: { path: '^packages/core/src/analysis/', pathNot: '\\.test\\.ts$' },
      to: { path: OTHER_CONTEXTS('analysis|schema') },
    },
    {
      name: 'comparison-depends-on-analysis-and-schema-only',
      severity: 'error',
      comment: 'Comparison may import only Analysis and Schema.',
      from: { path: '^packages/core/src/comparison/', pathNot: '\\.test\\.ts$' },
      to: { path: OTHER_CONTEXTS('comparison|analysis|schema') },
    },
    {
      name: 'extractor-depends-on-analysis-and-schema-only',
      severity: 'error',
      comment:
        'An extractor package may import only Analysis and Schema of the core. Test files may import the adapters to build a snapshot.',
      from: { path: '^packages/(convex|tanstack)/src/', pathNot: '\\.test\\.ts$' },
      to: {
        path: '^packages/core/src/',
        pathNot: '^packages/core/src/(analysis|schema)/index\\.ts$',
      },
    },
    {
      name: 'public-index-only-schema',
      severity: 'error',
      comment: 'Other code imports Schema only through schema/index.ts.',
      from: { path: ALL, pathNot: '^packages/core/src/schema/' },
      to: {
        path: '^packages/core/src/schema/',
        pathNot: '^packages/core/src/schema/index\\.ts$',
      },
    },
    {
      name: 'public-index-only-analysis',
      severity: 'error',
      comment:
        'Other code imports Analysis only through analysis/index.ts. The composition root also imports analysis/adapters/index.ts.',
      from: { path: ALL, pathNot: '^packages/core/src/analysis/' },
      to: {
        path: '^packages/core/src/analysis/',
        pathNot: '^packages/core/src/analysis/(index|adapters/index)\\.ts$',
      },
    },
    {
      name: 'public-index-only-comparison',
      severity: 'error',
      comment: 'Other code imports Comparison only through comparison/index.ts.',
      from: { path: ALL, pathNot: '^packages/core/src/comparison/' },
      to: {
        path: '^packages/core/src/comparison/',
        pathNot: '^packages/core/src/comparison/index\\.ts$',
      },
    },
    {
      name: 'domain-no-editor',
      severity: 'error',
      comment: 'The package @codeblocks/core must not import the Editor.',
      from: { path: '^packages/core/src/' },
      to: { path: '^src/editor/' },
    },
    {
      name: 'public-index-only-editor',
      severity: 'error',
      comment:
        'Other code imports Editor only through src/editor/index.ts. The composition root also imports src/editor/adapters/index.ts.',
      from: { path: ALL, pathNot: '^src/editor/' },
      to: {
        path: '^src/editor/',
        pathNot: '^src/editor/(index|adapters/index)\\.ts$',
      },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    // Resolve the subpath `exports` of @codeblocks/core to the real source files.
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default'],
    },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.app.json' },
    exclude: { path: '\\.d\\.ts$' },
  },
};
