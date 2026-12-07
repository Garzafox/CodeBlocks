/**
 * Import boundary rules.
 *
 * Why dependency-cruiser and not eslint-plugin-boundaries:
 * - It checks the whole import graph in one pass, so it finds cycles too.
 * - It reads the file system, so it sees real resolved paths and packages.
 * - It runs without ESLint, so the rules do not depend on the lint setup.
 *
 * The code lives in two places (ADR 0008):
 * - `packages/core/src/` is the package `@codeblocks/core`. It holds the engine contexts.
 * - `src/` is the editor app. It holds the Editor context and the composition root.
 *
 * Run it with `npm run depcruise`.
 */

// Every source file, in the package and in the app.
const ALL = '^(src|packages/(core|convex)/src)/';
// The adapters/ folders, in the package and in the app.
const ADAPTERS = '^(src|packages/core/src)/[^/]+/adapters/';

const CONTEXTS = [
  'modeling',
  'compilation',
  'execution',
  'library',
  'schemas',
  'schema',
  'analysis',
  'comparison',
];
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
      from: { path: '^packages/core/' },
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
        'Only an adapters/ folder imports typescript or fflate. An extractor package reads the program of the compiler, so it may import typescript. Test files may import them to check results.',
      from: {
        path: ALL,
        pathNot: ['/adapters/', '^packages/convex/src/', '\\.test\\.ts$'],
      },
      to: { path: '^node_modules/(typescript|fflate)/' },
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
        'Only src/main.ts creates adapters. Another file may import an adapters/ folder only for a test. packages/core/src/modeling/ports.ts is the one named exception (ADR 0005).',
      from: {
        path: ALL,
        pathNot: [
          '^src/main\\.ts$',
          '\\.test\\.ts$',
          ADAPTERS,
          '^packages/core/src/modeling/ports\\.ts$',
        ],
      },
      to: { path: ADAPTERS },
    },
    {
      name: 'schema-library-only-in-adapters',
      severity: 'error',
      comment:
        'Only an adapters/ folder and packages/core/src/schemas import valibot. Domain code and the UI trust their types (ADR 0006).',
      from: {
        path: ALL,
        pathNot: ['/adapters/', '^packages/core/src/schemas?/', '\\.test\\.ts$'],
      },
      to: { path: '^node_modules/valibot/' },
    },
    {
      name: 'schemas-only-from-adapters',
      severity: 'error',
      comment:
        'Only an adapters/ folder imports the schemas. Test files may import them to check results.',
      from: {
        path: ALL,
        pathNot: ['/adapters/', '^packages/core/src/schemas/', '\\.test\\.ts$'],
      },
      to: { path: '^packages/core/src/schemas/' },
    },
    {
      name: 'schemas-depend-on-modeling-only',
      severity: 'error',
      comment: 'The schemas may import only Modeling.',
      from: { path: '^packages/core/src/schemas/', pathNot: '\\.test\\.ts$' },
      to: { path: '^(packages/core/src/(compilation|execution|library)|src/editor)/' },
    },
    {
      name: 'public-index-only-schemas',
      severity: 'error',
      comment: 'Other code imports the schemas only through schemas/index.ts.',
      from: { path: ALL, pathNot: '^packages/core/src/schemas/' },
      to: {
        path: '^packages/core/src/schemas/',
        pathNot: '^packages/core/src/schemas/index\\.ts$',
      },
    },
    {
      name: 'adapters-do-not-use-other-adapters',
      severity: 'error',
      comment: 'An adapter does not import the adapters of another context.',
      from: { path: '^packages/core/src/([^/]+)/adapters/', pathNot: '\\.test\\.ts$' },
      to: { path: ADAPTERS, pathNot: '^packages/core/src/$1/adapters/' },
    },
    {
      name: 'editor-adapters-do-not-use-other-adapters',
      severity: 'error',
      comment: 'An adapter does not import the adapters of another context.',
      from: { path: '^src/editor/adapters/', pathNot: '\\.test\\.ts$' },
      to: { path: ADAPTERS, pathNot: '^src/editor/adapters/' },
    },
    // -----------------------------------------------------------------------
    // Bounded contexts (ADR 0003).
    // Compilation, Execution and Library depend on Modeling only.
    // Editor depends on all the other contexts. No other dependency is allowed.
    // Test files may use the Library as test data. They are not part of the shipped code.
    // -----------------------------------------------------------------------
    {
      name: 'modeling-depends-on-nothing',
      severity: 'error',
      comment: 'Modeling must not import another context.',
      from: { path: '^packages/core/src/modeling/', pathNot: '\\.test\\.ts$' },
      to: { path: '^(packages/core/src/(compilation|execution|library)|src/editor)/' },
    },
    {
      name: 'compilation-depends-on-modeling-only',
      severity: 'error',
      comment: 'Compilation may import only Modeling.',
      from: { path: '^packages/core/src/compilation/', pathNot: '\\.test\\.ts$' },
      to: { path: '^(packages/core/src/(execution|library)|src/editor)/' },
    },
    {
      name: 'execution-depends-on-modeling-only',
      severity: 'error',
      comment: 'Execution may import only Modeling.',
      from: { path: '^packages/core/src/execution/', pathNot: '\\.test\\.ts$' },
      to: { path: '^(packages/core/src/(compilation|library)|src/editor)/' },
    },
    {
      name: 'library-depends-on-modeling-only',
      severity: 'error',
      comment: 'Library may import only Modeling.',
      from: { path: '^packages/core/src/library/', pathNot: '\\.test\\.ts$' },
      to: { path: '^(packages/core/src/(compilation|execution)|src/editor)/' },
    },
    // -----------------------------------------------------------------------
    // The Codemap contexts (ADR 0009, section 3).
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
      from: { path: '^packages/convex/src/', pathNot: '\\.test\\.ts$' },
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
      comment: 'Only the root files may import the Editor.',
      from: { path: '^packages/core/src/' },
      to: { path: '^src/editor/' },
    },
    {
      name: 'public-index-only-modeling',
      severity: 'error',
      comment:
        'Other code imports Modeling only through modeling/index.ts. The composition root also imports modeling/adapters/index.ts.',
      from: { path: ALL, pathNot: '^packages/core/src/modeling/' },
      to: {
        path: '^packages/core/src/modeling/',
        pathNot: '^packages/core/src/modeling/(index|adapters/index)\\.ts$',
      },
    },
    {
      name: 'public-index-only-compilation',
      severity: 'error',
      comment:
        'Other code imports Compilation only through compilation/index.ts. The composition root also imports compilation/adapters/index.ts.',
      from: { path: ALL, pathNot: '^packages/core/src/compilation/' },
      to: {
        path: '^packages/core/src/compilation/',
        pathNot: '^packages/core/src/compilation/(index|adapters/index)\\.ts$',
      },
    },
    {
      name: 'public-index-only-execution',
      severity: 'error',
      comment:
        'Other code imports Execution only through execution/index.ts. The composition root also imports execution/adapters/index.ts. csp.ts also imports execution/sandbox-policy.ts.',
      from: { path: ALL, pathNot: '^packages/core/src/execution/' },
      to: {
        path: '^packages/core/src/execution/',
        pathNot:
          '^packages/core/src/execution/(index|adapters/index|sandbox-policy)\\.ts$',
      },
    },
    {
      name: 'public-index-only-library',
      severity: 'error',
      comment:
        'Other code imports Library only through library/index.ts. The composition root also imports library/adapters/index.ts.',
      from: { path: ALL, pathNot: '^packages/core/src/library/' },
      to: {
        path: '^packages/core/src/library/',
        pathNot: '^packages/core/src/library/(index|adapters/index)\\.ts$',
      },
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
