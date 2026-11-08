import js from '@eslint/js';
import globals from 'globals';
import svelte from 'eslint-plugin-svelte';
import prettier from 'eslint-config-prettier';
import sonarjs from 'eslint-plugin-sonarjs';
import tseslint from 'typescript-eslint';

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
    // Complexity and size rules. They start at "warn".
    // Switch them to "error" when the refactor removes all warnings.
    plugins: { sonarjs },
    rules: {
      'sonarjs/cognitive-complexity': ['warn', 15],
      complexity: ['warn', 10],
      'max-depth': ['warn', 4],
      'max-params': ['warn', 4],
      'max-lines-per-function': [
        'warn',
        { max: 60, skipBlankLines: true, skipComments: true },
      ],
      'max-lines': ['warn', { max: 400, skipBlankLines: true, skipComments: true }],
    },
  },
  {
    // src/core and src/engine must work without Svelte.
    // Import rules live in .dependency-cruiser.cjs. This rule bans Svelte runes.
    files: ['src/core/**', 'src/engine/**'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector:
            "CallExpression[callee.name=/^\\$(state|derived|effect|props|bindable|inspect|host)$/]",
          message: 'Svelte runes are not allowed in src/core and src/engine.',
        },
        {
          selector:
            "CallExpression[callee.object.name=/^\\$(state|derived|effect)$/]",
          message: 'Svelte runes are not allowed in src/core and src/engine.',
        },
      ],
    },
  },
  {
    // Narrow exception. The project store uses runes today.
    // Issue #2 owns the redesign of this store. Remove this block when it closes.
    files: ['src/core/project.svelte.ts'],
    rules: { 'no-restricted-syntax': 'off' },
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
