/**
 * Import boundary rules.
 *
 * Why dependency-cruiser and not eslint-plugin-boundaries:
 * - It checks the whole import graph in one pass, so it finds cycles too.
 * - It reads the file system, so it sees real resolved paths and packages.
 * - It runs without ESLint, so the rules do not depend on the lint setup.
 *
 * Run it with `npm run depcruise`.
 */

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
      name: 'domain-no-svelte',
      severity: 'error',
      comment:
        'Modeling, Compilation, Execution and Library must work without Svelte. They must not import svelte or @xyflow/svelte.',
      from: { path: '^src/(modeling|compilation|execution|library)/' },
      to: { path: '^node_modules/(svelte|@xyflow/svelte)/' },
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
        'Only an adapters/ folder imports typescript or fflate. Test files may import them to check results.',
      from: { path: '^src/', pathNot: ['/adapters/', '\\.test\\.ts$'] },
      to: { path: '^node_modules/(typescript|fflate)/' },
    },
    {
      name: 'ui-libraries-only-in-editor',
      severity: 'error',
      comment: 'Only the Editor imports svelte, @xyflow/svelte or shiki.',
      from: { path: '^src/', pathNot: '^src/editor/' },
      to: { path: '^node_modules/(svelte|@xyflow/svelte|shiki)/' },
    },
    {
      name: 'adapters-only-from-composition-root',
      severity: 'error',
      comment:
        'Only src/main.ts creates adapters. Another file may import an adapters/ folder only for a test. src/modeling/ports.ts is the one named exception (ADR 0005).',
      from: {
        path: '^src/',
        pathNot: [
          '^src/main\\.ts$',
          '\\.test\\.ts$',
          '^src/[^/]+/adapters/',
          '^src/modeling/ports\\.ts$',
        ],
      },
      to: { path: '^src/[^/]+/adapters/' },
    },
    {
      name: 'schema-library-only-in-adapters',
      severity: 'error',
      comment:
        'Only an adapters/ folder and src/schemas import valibot. Domain code and the UI trust their types (ADR 0006).',
      from: { path: '^src/', pathNot: ['/adapters/', '^src/schemas/', '\\.test\\.ts$'] },
      to: { path: '^node_modules/valibot/' },
    },
    {
      name: 'schemas-only-from-adapters',
      severity: 'error',
      comment:
        'Only an adapters/ folder imports src/schemas. Test files may import it to check results.',
      from: { path: '^src/', pathNot: ['/adapters/', '^src/schemas/', '\\.test\\.ts$'] },
      to: { path: '^src/schemas/' },
    },
    {
      name: 'schemas-depend-on-modeling-only',
      severity: 'error',
      comment: 'src/schemas may import only Modeling.',
      from: { path: '^src/schemas/', pathNot: '\\.test\\.ts$' },
      to: { path: '^src/(compilation|execution|library|editor)/' },
    },
    {
      name: 'public-index-only-schemas',
      severity: 'error',
      comment: 'Other code imports src/schemas only through src/schemas/index.ts.',
      from: { path: '^src/', pathNot: '^src/schemas/' },
      to: { path: '^src/schemas/', pathNot: '^src/schemas/index\\.ts$' },
    },
    {
      name: 'adapters-do-not-use-other-adapters',
      severity: 'error',
      comment: 'An adapter does not import the adapters of another context.',
      from: { path: '^src/([^/]+)/adapters/', pathNot: '\\.test\\.ts$' },
      to: { path: '^src/[^/]+/adapters/', pathNot: '^src/$1/adapters/' },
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
      from: { path: '^src/modeling/', pathNot: '\\.test\\.ts$' },
      to: { path: '^src/(compilation|execution|library|editor)/' },
    },
    {
      name: 'compilation-depends-on-modeling-only',
      severity: 'error',
      comment: 'Compilation may import only Modeling.',
      from: { path: '^src/compilation/', pathNot: '\\.test\\.ts$' },
      to: { path: '^src/(execution|library|editor)/' },
    },
    {
      name: 'execution-depends-on-modeling-only',
      severity: 'error',
      comment: 'Execution may import only Modeling.',
      from: { path: '^src/execution/', pathNot: '\\.test\\.ts$' },
      to: { path: '^src/(compilation|library|editor)/' },
    },
    {
      name: 'library-depends-on-modeling-only',
      severity: 'error',
      comment: 'Library may import only Modeling.',
      from: { path: '^src/library/', pathNot: '\\.test\\.ts$' },
      to: { path: '^src/(compilation|execution|editor)/' },
    },
    {
      name: 'domain-no-editor',
      severity: 'error',
      comment: 'Only the root files may import the Editor.',
      from: { path: '^src/(modeling|compilation|execution|library)/' },
      to: { path: '^src/editor/' },
    },
    {
      name: 'public-index-only-modeling',
      severity: 'error',
      comment:
        'Other code imports Modeling only through src/modeling/index.ts. The composition root also imports src/modeling/adapters/index.ts.',
      from: { path: '^src/', pathNot: '^src/modeling/' },
      to: {
        path: '^src/modeling/',
        pathNot: '^src/modeling/(index|adapters/index)\\.ts$',
      },
    },
    {
      name: 'public-index-only-compilation',
      severity: 'error',
      comment:
        'Other code imports Compilation only through src/compilation/index.ts. The composition root also imports src/compilation/adapters/index.ts.',
      from: { path: '^src/', pathNot: '^src/compilation/' },
      to: {
        path: '^src/compilation/',
        pathNot: '^src/compilation/(index|adapters/index)\\.ts$',
      },
    },
    {
      name: 'public-index-only-execution',
      severity: 'error',
      comment:
        'Other code imports Execution only through src/execution/index.ts. The composition root also imports src/execution/adapters/index.ts.',
      from: { path: '^src/', pathNot: '^src/execution/' },
      to: {
        path: '^src/execution/',
        pathNot: '^src/execution/(index|adapters/index)\\.ts$',
      },
    },
    {
      name: 'public-index-only-library',
      severity: 'error',
      comment:
        'Other code imports Library only through src/library/index.ts. The composition root also imports src/library/adapters/index.ts.',
      from: { path: '^src/', pathNot: '^src/library/' },
      to: {
        path: '^src/library/',
        pathNot: '^src/library/(index|adapters/index)\\.ts$',
      },
    },
    {
      name: 'public-index-only-editor',
      severity: 'error',
      comment:
        'Other code imports Editor only through src/editor/index.ts. The composition root also imports src/editor/adapters/index.ts.',
      from: { path: '^src/', pathNot: '^src/editor/' },
      to: {
        path: '^src/editor/',
        pathNot: '^src/editor/(index|adapters/index)\\.ts$',
      },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.app.json' },
    exclude: { path: '\\.d\\.ts$' },
  },
};
