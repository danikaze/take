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
    // TODO(roadmap step 2): define real elements/element-types once module
    // boundaries are settled — currently a no-op placeholder.
    plugins: { boundaries },
    settings: {
      'boundaries/elements': [{}],
    },
    rules: {
      'boundaries/element-types': ['error', {}],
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
