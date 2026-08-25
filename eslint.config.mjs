import eslintComments from '@eslint-community/eslint-plugin-eslint-comments';
import js from '@eslint/js';
import boundaries from 'eslint-plugin-boundaries';
import reactHooks from 'eslint-plugin-react-hooks';
import unicorn from 'eslint-plugin-unicorn';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      'node_modules/**',
      'out/**',
      'dist/**',
      'coverage/**',
      'playwright-report/**',
      'test-results/**',
      'storybook-static/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    plugins: {
      unicorn,
      'eslint-comments': eslintComments,
    },
    rules: {
      '@typescript-eslint/consistent-type-definitions': ['error', 'type'],
      // require a description after eslint-disable
      'eslint-comments/require-description': 'error',
      // require a `eslint-enable` for every `eslint-disable`
      // (strictly with no-aggregating-enable )
      'eslint-comments/disable-enable-pair': 'error',
      'eslint-comments/no-aggregating-enable': 'error',
      // forbid duplicated `eslint-disable` comments
      'eslint-comments/no-duplicate-disable': 'error',
      // forbid disabling all rules (e.g. /* eslint-disable */)
      'eslint-comments/no-unlimited-disable': 'error',
      // disallow unused `eslint-disable` comments
      'eslint-comments/no-unused-disable': 'error',
      // disallow unused `eslint-enable` comments that have no effect
      'eslint-comments/no-unused-enable': 'error',

      // require kebab-case in file names for consistency
      'unicorn/filename-case': ['error', { case: 'kebabCase' }],
      // require the `node:` protocol prefix when importing Node.js builtins
      'unicorn/prefer-node-protocol': 'error',

      'no-restricted-imports': [
        'error',
        {
          patterns: [
            // Forbid importing from "private" folders outside their owning directory.
            // This enforces encapsulation, simulating something similar to "protected" exports.
            {
              group: [
                '**/private/**/*',
                // Allow local relative access
                '!./private/**',
              ],
              message:
                'Do not import from a private folder outside its owning directory.',
            },
          ],
        },
      ],
    },
  },
  {
    // Layer direction for the renderer (see AGENTS.md "UI architecture"):
    // screens → shared → ui. `ui` stays app-agnostic; `shared` stays pure.
    plugins: { boundaries },
    settings: {
      'import/resolver': {
        typescript: {
          project: ['tsconfig.web.json', 'tsconfig.node.json'],
          noWarnOnMultipleProjects: true,
        },
      },
      'boundaries/elements': [
        { type: 'ui', pattern: 'src/renderer/components/ui' },
        { type: 'shared', pattern: 'src/renderer/components/shared' },
        { type: 'screens', pattern: 'src/renderer/components/screens' },
        { type: 'state', pattern: 'src/renderer/state' },
        { type: 'lib', pattern: 'src/renderer/lib' },
      ],
      'boundaries/files': [
        { category: 'renderer-api', pattern: 'src/renderer/api.ts' },
      ],
    },
    rules: {
      'boundaries/dependencies': [
        'error',
        {
          // Fail closed: anything not explicitly allowed below is blocked,
          // so a new element type starts with zero cross-layer access.
          default: 'disallow',
          policies: [
            {
              from: { element: { type: 'ui' } },
              allow: [{ to: { element: { types: { anyOf: ['ui', 'lib'] } } } }],
            },
            {
              from: { element: { type: 'shared' } },
              allow: [
                {
                  to: {
                    element: { types: { anyOf: ['shared', 'ui', 'lib'] } },
                  },
                },
              ],
            },
            {
              from: { element: { type: 'screens' } },
              allow: [
                {
                  to: {
                    element: {
                      types: { anyOf: ['ui', 'shared', 'state', 'lib'] },
                    },
                  },
                },
                { to: { file: { categories: 'renderer-api' } } },
              ],
            },
            {
              from: { element: { type: 'lib' } },
              allow: [{ to: { element: { type: 'lib' } } }],
            },
            {
              from: { element: { type: 'state' } },
              allow: [{ to: { element: { type: 'state' } } }],
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/renderer/**/*.{ts,tsx}'],
    plugins: {
      'react-hooks': reactHooks,
    },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
    },
  }
);
