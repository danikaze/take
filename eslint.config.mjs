import eslintComments from '@eslint-community/eslint-plugin-eslint-comments';
import js from '@eslint/js';
import boundaries from 'eslint-plugin-boundaries';
import reactHooks from 'eslint-plugin-react-hooks';
import unicorn from 'eslint-plugin-unicorn';
import tseslint from 'typescript-eslint';

// ---- no-restricted-imports building blocks -------------------------------
// A rule entry REPLACES the previous one for a matching file (flat config
// does not merge rule options), so every override block below re-declares
// the full pattern list for its scope via restrictedImports().

// Forbid importing from "private" folders outside their owning directory.
// This enforces encapsulation, simulating something similar to "protected" exports.
const noPrivateImports = {
  group: [
    '**/private/**/*',
    // Allow local relative access
    '!./private/**',
  ],
  message: 'Do not import from a private folder outside its owning directory.',
};

// headless-ui is an implementation detail of the ui layer: every primitive
// gets wrapped in a components/ui component before the rest of the app uses it.
const noHeadlessUi = {
  group: ['@headlessui/*'],
  message:
    'Wrap headless-ui primitives in a components/ui component instead of importing them directly.',
};

// Keeps IDE auto-imports from dragging Storybook into app code.
const noStorybook = {
  group: ['@storybook/*', 'storybook', 'storybook/*'],
  message: 'Storybook imports belong only in *.stories.tsx files.',
};

// Main's electron-free layers (roadmap 5.1, 4 and 7): the job manager, the
// binary resolver, the audio proxies, the ffmpeg library and the logger hold
// the logic worth unit-testing, and vitest can only load them while nothing
// in them imports Electron. The IPC adapters (src/main/api) are the one place
// main touches `electron` on their behalf.
const noElectron = {
  group: ['electron', 'electron/*', '@electron/*'],
  message:
    'src/main/jobs, src/main/binaries, src/main/audio-proxies, src/main/ffmpeg and src/main/logs must stay electron-free (unit-testable); wire Electron in src/main/api instead.',
};

// Keeps IDE auto-imports from dragging Playwright into app or unit-test code.
const noPlaywright = {
  group: ['@playwright/*', 'playwright', 'playwright/*'],
  message:
    'Playwright imports belong only in *.spec.ts files (and playwright.config.ts).',
};

/**
 * The complete `no-restricted-imports` entry for one scope: the private-folder
 * ban plus whichever package bans apply there.
 */
const restrictedImports = (...patterns) => ({
  'no-restricted-imports': [
    'error',
    { patterns: [noPrivateImports, ...patterns] },
  ],
});

export default tseslint.config(
  {
    ignores: [
      'node_modules/**',
      'out/**',
      'dist/**',
      'pages/**',
      'coverage/**',
      'playwright-report/**',
      'test-results/**',
      'storybook-static/**',
      'tests/assets/**',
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

      // Default for every file: all package bans active. The blocks below
      // re-open exactly what each scope legitimately needs.
      ...restrictedImports(noHeadlessUi, noStorybook, noPlaywright),
    },
  },
  {
    // The ui layer wraps headless-ui, so it may import it.
    files: ['src/renderer/components/ui/**'],
    rules: restrictedImports(noStorybook, noPlaywright),
  },
  {
    // Stories may import Storybook (but only ui stories may use headless-ui).
    files: ['**/*.stories.tsx'],
    rules: restrictedImports(noHeadlessUi, noPlaywright),
  },
  {
    files: ['src/renderer/components/ui/**/*.stories.tsx'],
    rules: restrictedImports(noPlaywright),
  },
  {
    // E2e specs, their helpers (tests/e2e/*.ts), and the Playwright config
    // may import Playwright.
    files: ['**/*.spec.ts', 'tests/e2e/**', 'playwright.config.ts'],
    rules: restrictedImports(noHeadlessUi, noStorybook),
  },
  {
    // Storybook's own config imports Storybook, obviously.
    files: ['.storybook/**'],
    rules: restrictedImports(noHeadlessUi, noPlaywright),
  },
  {
    // App code logs through the application logger (`log` from
    // src/main/logs, or src/renderer/state/logs in the renderer), never
    // straight to the console: the logger's transports decide where an
    // entry goes (file, dev console, the Logs screen). Only the console
    // transports themselves touch `console`: main's is its own file,
    // exempted here; the renderer's echo (state/logs.ts) is two lines,
    // each disabled inline with its reason.
    files: ['src/**'],
    ignores: ['src/main/logs/private/console-transport.ts'],
    rules: { 'no-console': 'error' },
  },
  {
    // Main's electron-free layers — see noElectron.
    files: [
      'src/main/jobs/**',
      'src/main/binaries/**',
      'src/main/audio-proxies/**',
      'src/main/ffmpeg/**',
      'src/main/logs/**',
    ],
    rules: restrictedImports(
      noHeadlessUi,
      noStorybook,
      noPlaywright,
      noElectron
    ),
  },
  {
    // Two kinds of boundaries (see AGENTS.md):
    // - Renderer layer direction ("UI architecture"): screens → shared → ui.
    //   `ui` stays app-agnostic; `shared` stays pure.
    // - Process boundaries: src/shared is importable by everyone but imports
    //   nothing process-specific; main/preload never reach into the renderer.
    plugins: { boundaries },
    settings: {
      'import/resolver': {
        typescript: {
          project: ['tsconfig.web.json', 'tsconfig.node.json'],
          noWarnOnMultipleProjects: true,
        },
      },
      'boundaries/elements': [
        { type: 'main', pattern: 'src/main' },
        { type: 'preload', pattern: 'src/preload' },
        // src/shared — cross-process code; distinct from the renderer's
        // `shared` components layer below.
        { type: 'shared', pattern: 'src/shared' },
        // src/renderer/shared — renderer-ONLY code shared across the
        // renderer's big parts (components, state, screens): types,
        // utilities, …. The domain data types (media, jobs) used to live
        // here; they graduated to src/shared in roadmap 5.7.
        { type: 'renderer/shared', pattern: 'src/renderer/shared' },
        {
          type: 'renderer/components/ui',
          pattern: 'src/renderer/components/ui',
        },
        {
          type: 'renderer/components/shared',
          pattern: 'src/renderer/components/shared',
        },
        {
          type: 'renderer/screens',
          pattern: 'src/renderer/screens',
        },
        { type: 'renderer/state', pattern: 'src/renderer/state' },
        { type: 'renderer/api', pattern: 'src/renderer/api' },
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
              from: { element: { type: 'main' } },
              allow: [
                {
                  to: {
                    element: { types: { anyOf: ['main', 'shared'] } },
                  },
                },
              ],
            },
            {
              from: { element: { type: 'preload' } },
              allow: [
                {
                  to: {
                    element: { types: { anyOf: ['preload', 'shared'] } },
                  },
                },
              ],
            },
            {
              from: { element: { type: 'shared' } },
              allow: [{ to: { element: { type: 'shared' } } }],
            },
            {
              // Data types only by convention: ui components may consume a
              // renderer/shared data shape (e.g. file-info's FileDescriptor)
              // but must stay app-agnostic — no jobs/stream domain logic.
              from: { element: { type: 'renderer/components/ui' } },
              allow: [
                {
                  to: {
                    element: {
                      types: {
                        anyOf: [
                          'renderer/components/ui',
                          'renderer/shared',
                          'shared',
                        ],
                      },
                    },
                  },
                },
              ],
            },
            {
              from: { element: { type: 'renderer/components/shared' } },
              allow: [
                {
                  to: {
                    element: {
                      types: {
                        anyOf: [
                          'renderer/components/shared',
                          'renderer/components/ui',
                          'renderer/shared',
                          'shared',
                        ],
                      },
                    },
                  },
                },
              ],
            },
            {
              from: { element: { type: 'renderer/shared' } },
              allow: [
                {
                  to: {
                    element: {
                      types: { anyOf: ['renderer/shared', 'shared'] },
                    },
                  },
                },
              ],
            },
            {
              from: { element: { type: 'renderer/screens' } },
              allow: [
                {
                  to: {
                    element: {
                      types: {
                        anyOf: [
                          'renderer/components/ui',
                          'renderer/components/shared',
                          'renderer/state',
                          'renderer/shared',
                          'shared',
                        ],
                      },
                    },
                  },
                },
              ],
            },
            {
              // State is the ONLY caller of the typed API wrappers: API data
              // reaches components through state hooks, never directly.
              from: { element: { type: 'renderer/state' } },
              allow: [
                {
                  to: {
                    element: {
                      types: {
                        anyOf: [
                          'renderer/state',
                          'renderer/shared',
                          'renderer/api',
                          'shared',
                        ],
                      },
                    },
                  },
                },
              ],
            },
            {
              // The typed API wrappers re-export the src/shared contract.
              from: { element: { type: 'renderer/api' } },
              allow: [
                {
                  to: {
                    element: { types: { anyOf: ['renderer/api', 'shared'] } },
                  },
                },
              ],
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
