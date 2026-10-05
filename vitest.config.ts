import tsconfigPaths from 'vite-tsconfig-paths';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [
    // Aliases come straight from tsconfig.node.json's `paths` — the single
    // source of truth for what the node project (tests included) may
    // resolve. Deliberately NOT the web project: tests must not be able to
    // import renderer code (environment-agnostic helpers live in src/shared).
    tsconfigPaths({ projects: ['./tsconfig.node.json'] }),
  ],
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node',
    // The run's temp folder under `<temp>/take-media-tool/unit/`, deleted
    // when the run ends.
    globalSetup: ['tests/unit/global-setup.ts'],
  },
});
