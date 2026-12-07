import js from '@eslint/js';
import globals from 'globals';
import svelte from 'eslint-plugin-svelte';
import prettier from 'eslint-config-prettier';
import sonarjs from 'eslint-plugin-sonarjs';
import tseslint from 'typescript-eslint';

const runeMessage = 'Svelte runes are not allowed outside the Editor context.';
const runeSelectors = [
  {
    selector:
      'CallExpression[callee.name=/^\\$(state|derived|effect|props|bindable|inspect|host)$/]',
    message: runeMessage,
  },
  {
    selector: 'CallExpression[callee.object.name=/^\\$(state|derived|effect)$/]',
    message: runeMessage,
  },
];

// `X.body` or `body`: the body of a graph definition.
const isBody = (path) =>
  `:matches([${path}.name='body'], [${path}.property.name='body'])`;
const bodyWriteMessage =
  'Only Modeling changes body.nodes and body.edges. Call a command through the store.';
const bodyWriteSelectors = [
  {
    // body.nodes = ...   def.body.edges = ...
    selector: `AssignmentExpression[left.property.name=/^(nodes|edges)$/]${isBody('left.object')}`,
    message: bodyWriteMessage,
  },
  {
    // body.nodes[i] = ...
    selector: `AssignmentExpression[left.object.property.name=/^(nodes|edges)$/]${isBody('left.object.object')}`,
    message: bodyWriteMessage,
  },
  {
    // body.nodes.push(...)   def.body.edges.splice(...)
    selector: `CallExpression[callee.property.name=/^(push|pop|shift|unshift|splice|sort|reverse|fill|copyWithin)$/][callee.object.property.name=/^(nodes|edges)$/]${isBody('callee.object.object')}`,
    message: bodyWriteMessage,
  },
  {
    selector: `UnaryExpression[operator='delete'][argument.object.property.name=/^(nodes|edges)$/]${isBody('argument.object.object')}`,
    message: bodyWriteMessage,
  },
];

// ---------------------------------------------------------------------------
// Infrastructure rules (ADR 0005 and ADR 0006).
// ---------------------------------------------------------------------------

// To add a new external SDK (for example `stripe`, `resend` or `posthog-js`):
// 1. Add the package name to `infrastructurePackages`.
// 2. Add the same name to the rule `infrastructure-only-in-adapters` in
//    .dependency-cruiser.cjs.
// 3. Write the adapter in an `adapters/` folder, and create it in `src/main.ts`.
// Only `adapters/` folders may then import the package.
const infrastructurePackages = ['typescript', 'fflate', 'node:child_process'];
// UI libraries. Only the Editor may import them.
const uiPackages = ['@xyflow/svelte', 'shiki', 'svelte'];

const infraImportMessage =
  'Only an adapters/ folder may import this package (ADR 0005). Use a service port.';
const uiImportMessage = 'Only the Editor may import this package (ADR 0005).';
const infraGroup = { packages: infrastructurePackages, message: infraImportMessage };
const uiGroup = { packages: uiPackages, message: uiImportMessage };
// The schema library. Only adapters/ folders and packages/core/src/schemas may import it (ADR 0006).
const schemaGroup = {
  packages: ['valibot'],
  message:
    'Only adapters/ folders and packages/core/src/schemas may import this package (ADR 0006).',
};

const restrictImports = (...groups) => ({
  paths: groups.flatMap(({ packages, message }) =>
    packages.map((name) => ({ name, message })),
  ),
  patterns: groups.flatMap(({ packages, message }) =>
    packages.map((name) => ({ group: [`${name}/*`], message })),
  ),
});

const infraGlobals = ['indexedDB', 'localStorage', 'sessionStorage', 'Worker'].map(
  (name) => ({
    name,
    message: 'Only an adapters/ folder may use this API (ADR 0005). Use a service port.',
  }),
);

const throwSelector = {
  selector: 'ThrowStatement',
  message:
    'Do not throw. Return a Result (ADR 0006). Only adapters/ folders and the Editor UI may throw.',
};

// What each context bans in `no-restricted-syntax`. The last matching block
// wins in a flat config, so each block lists all the selectors of its files.
const syntaxFor = (ctx, { withThrow }) => [
  ...(ctx === 'editor' ? [] : runeSelectors),
  ...(ctx === 'modeling' ? [] : bodyWriteSelectors),
  ...(withThrow ? [throwSelector] : []),
];

// The engine contexts are in the package @codeblocks/core (ADR 0008). The Editor is in the app.
const contextNames = [
  'modeling',
  'compilation',
  'execution',
  'library',
  'schema',
  'analysis',
  'comparison',
  'editor',
];
const contextRoot = (ctx) =>
  ctx === 'editor' ? 'src/editor' : `packages/core/src/${ctx}`;
const infrastructureBlocks = contextNames.flatMap((ctx) => {
  const root = contextRoot(ctx);
  const files = [`${root}/**/*.{ts,svelte}`];
  const isEditor = ctx === 'editor';
  const nonAdapterImports = isEditor
    ? restrictImports(infraGroup, schemaGroup)
    : restrictImports(infraGroup, uiGroup, schemaGroup);
  return [
    {
      files,
      rules: {
        'no-restricted-imports': ['error', nonAdapterImports],
        'no-restricted-globals': ['error', ...infraGlobals],
        'no-restricted-syntax': ['error', ...syntaxFor(ctx, { withThrow: true })],
      },
    },
    {
      // Adapters may use infrastructure libraries. Other contexts still keep out the UI libraries.
      files: [`${root}/adapters/**`],
      rules: {
        'no-restricted-imports': isEditor ? 'off' : ['error', restrictImports(uiGroup)],
        'no-restricted-globals': 'off',
        'no-restricted-syntax': ['error', ...syntaxFor(ctx, { withThrow: false })],
      },
    },
    {
      // Tests may use any package to check results. They are not shipped.
      files: [`${root}/**/*.test.ts`],
      rules: {
        'no-restricted-imports': 'off',
        'no-restricted-globals': 'off',
        'no-restricted-syntax': ['error', ...syntaxFor(ctx, { withThrow: false })],
      },
    },
    ...(isEditor
      ? [
          {
            files: ['src/editor/ui/**'],
            ignores: ['src/editor/ui/**/*.test.ts'],
            rules: {
              'no-restricted-syntax': ['error', ...syntaxFor(ctx, { withThrow: false })],
            },
          },
        ]
      : []),
  ];
});

export default tseslint.config(
  { ignores: ['dist/', 'node_modules/', 'coverage/'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  ...svelte.configs['flat/recommended'],
  {
    languageOptions: {
      globals: { ...globals.browser, ...globals.worker },
    },
    rules: {
      // A timer handle is declared first, then set in a later closure.
      'prefer-const': ['error', { ignoreReadBeforeAssign: true }],
      // The Map and Set values in this code are local scratch data.
      // The UI never needs to react to them, so plain Map and Set are correct.
      'svelte/prefer-svelte-reactivity': 'off',
    },
  },
  {
    files: ['**/*.svelte', '**/*.svelte.ts'],
    languageOptions: {
      parserOptions: { parser: tseslint.parser },
    },
  },
  {
    files: ['**/*.svelte'],
    rules: {
      // `let { a } = $props()` must use `let`. The rule cannot see rune props.
      'prefer-const': 'off',
    },
  },
  {
    // Complexity and size rules. The code base passes them with no warnings.
    plugins: { sonarjs },
    rules: {
      'sonarjs/cognitive-complexity': ['error', 15],
      complexity: ['error', 10],
      'max-depth': ['error', 4],
      'max-params': ['error', 4],
      'max-lines-per-function': [
        'error',
        { max: 60, skipBlankLines: true, skipComments: true },
      ],
      'max-lines': ['error', { max: 400, skipBlankLines: true, skipComments: true }],
    },
  },
  ...infrastructureBlocks,
  {
    // The Schema context (ADR 0009). It uses the schema library and no infrastructure.
    files: ['packages/core/src/schema/**'],
    ignores: ['packages/core/src/schema/**/*.test.ts'],
    rules: {
      'no-restricted-imports': ['error', restrictImports(infraGroup, uiGroup)],
    },
  },
  {
    // The extractor packages (ADR 0009). They read the program of the compiler, so they may import typescript.
    files: ['packages/convex/src/**/*.ts'],
    ignores: ['packages/convex/src/**/*.test.ts'],
    rules: {
      'no-restricted-imports': ['error', restrictImports(uiGroup, schemaGroup)],
      'no-restricted-globals': ['error', ...infraGlobals],
      'no-restricted-syntax': ['error', ...syntaxFor('extractor', { withThrow: true })],
    },
  },
  {
    // The boundary schemas. They use the schema library, and nothing else outside Modeling.
    files: ['packages/core/src/schemas/**'],
    ignores: ['packages/core/src/schemas/**/*.test.ts'],
    rules: {
      'no-restricted-imports': ['error', restrictImports(infraGroup, uiGroup)],
      'no-restricted-globals': ['error', ...infraGlobals],
      'no-restricted-syntax': [
        'error',
        ...runeSelectors,
        ...bodyWriteSelectors,
        throwSelector,
      ],
    },
  },
  {
    // The root files and the test helpers. They are not part of a context.
    files: ['src/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        restrictImports(infraGroup, uiGroup, schemaGroup),
      ],
      'no-restricted-globals': ['error', ...infraGlobals],
      'no-restricted-syntax': [
        'error',
        ...runeSelectors,
        ...bodyWriteSelectors,
        throwSelector,
      ],
    },
  },
  {
    files: ['packages/core/src/testing/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        restrictImports(infraGroup, uiGroup, schemaGroup),
      ],
      'no-restricted-syntax': ['error', ...runeSelectors, ...bodyWriteSelectors],
    },
  },
  {
    files: ['packages/core/src/testing/git-fixture.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        restrictImports(
          { packages: ['typescript', 'fflate'], message: infraImportMessage },
          uiGroup,
          schemaGroup,
        ),
      ],
    },
  },
  {
    // Tests are long by nature. Keep the size rules away from them.
    files: [
      '**/*.test.ts',
      'packages/core/src/testing/contracts/**',
      'src/editor/testing/*.contract.ts',
    ],
    rules: {
      'max-lines': 'off',
      'max-lines-per-function': 'off',
    },
  },
  {
    // The app imports the engine through the package name only (ADR 0008).
    files: ['src/**/*.{ts,svelte}'],
    ignores: ['src/**/*.test.ts'],
    rules: {
      'no-restricted-imports': 'off',
    },
  },
  {
    files: ['*.config.{js,ts,cjs}', '.dependency-cruiser.cjs'],
    languageOptions: { globals: globals.node },
  },
  // Keep last. It turns off rules that conflict with Prettier.
  prettier,
  ...svelte.configs['flat/prettier'],
);
