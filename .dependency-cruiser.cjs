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
      name: 'core-engine-no-svelte',
      severity: 'error',
      comment:
        'src/core and src/engine must work without Svelte. They must not import svelte or @xyflow/svelte.',
      from: { path: '^src/(core|engine)/' },
      to: { path: '^node_modules/(svelte|@xyflow/svelte)/' },
    },
    {
      name: 'core-engine-no-ui',
      severity: 'error',
      comment: 'src/core and src/engine must not import src/ui.',
      from: { path: '^src/(core|engine)/' },
      to: { path: '^src/ui/' },
    },
    {
      name: 'library-no-ui',
      severity: 'error',
      comment: 'src/library must not import src/ui.',
      from: { path: '^src/library/' },
      to: { path: '^src/ui/' },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.app.json' },
    exclude: { path: '\\.d\\.ts$' },
  },
};
