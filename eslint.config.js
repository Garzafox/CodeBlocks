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
  {
    // Only Modeling changes `body.nodes` and `body.edges` (ADR 0004).
    // Other code reads them. It changes them through the store.
    files: ['src/**/*.{ts,svelte}'],
    ignores: ['src/modeling/**'],
    rules: { 'no-restricted-syntax': ['error', ...bodyWriteSelectors] },
  },
  {
    // Modeling, Compilation, Execution and Library must work without Svelte.
    // Import rules live in .dependency-cruiser.cjs. This rule bans Svelte runes.
    files: ['src/compilation/**', 'src/execution/**', 'src/library/**'],
    rules: { 'no-restricted-syntax': ['error', ...runeSelectors, ...bodyWriteSelectors] },
  },
  {
    files: ['src/modeling/**'],
    rules: { 'no-restricted-syntax': ['error', ...runeSelectors] },
  },
  {
    // Tests are long by nature. Keep the size rules away from them.
    files: ['**/*.test.ts'],
    rules: {
      'max-lines': 'off',
      'max-lines-per-function': 'off',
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
