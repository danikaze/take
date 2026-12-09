import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'electron-vite';

const nodeAliases = {
  '@main': resolve('src/main'),
  '@shared': resolve('src/shared'),
};

/**
 * Last-commit info baked into the preload bundle (git is unavailable at
 * runtime in a packaged app). Both fields are `undefined` when the build does
 * not run from a git checkout (e.g. a source tarball) or git is not installed.
 */
function getGitInfo(): {
  commitHash: string | undefined;
  commitDate: string | undefined;
} {
  const run = (command: string, env?: NodeJS.ProcessEnv): string =>
    execSync(command, { encoding: 'utf8', env }).trim();
  try {
    return {
      commitHash: run('git rev-parse --short HEAD'),
      commitDate: run('git log -1 --date=iso-strict-local --format=%cd', {
        ...process.env,
        TZ: 'UTC0',
      }),
    };
  } catch {
    return { commitHash: undefined, commitDate: undefined };
  }
}

/**
 * The app title: electron-builder.yml's `productName` — the single source of
 * truth (see AGENTS.md "App identity & build info"). Read with a line regex
 * to avoid a YAML-parser dependency for one flat key.
 */
function getProductName(): string {
  const builderConfig = readFileSync('electron-builder.yml', 'utf8');
  const match = /^productName:\s*(.+?)\s*$/m.exec(builderConfig);
  const productName = match?.[1]?.replace(/^(['"])(.*)\1$/, '$2');
  if (!productName) {
    throw new Error('productName not found in electron-builder.yml');
  }
  return productName;
}

/** Converts values into Vite `define` entries: a JSON literal, or the `undefined` expression. */
const define = (
  values: Record<string, string | undefined>
): Record<string, string> =>
  Object.fromEntries(
    Object.entries(values).map(([key, value]) => [
      key,
      value === undefined ? 'undefined' : JSON.stringify(value),
    ])
  );

const packageJson = JSON.parse(readFileSync('package.json', 'utf8')) as {
  version: string;
  description: string;
  author: string;
};
const gitInfo = getGitInfo();

// Build-time app identity shared by main and preload. Preload exposes its
// public values through window.appConstants.
const buildDefines = define({
  __APP_PRODUCT_NAME__: getProductName(),
  __APP_VERSION__: packageJson.version,
  __APP_DESCRIPTION__: packageJson.description,
  __APP_AUTHOR__: packageJson.author,
  __GIT_COMMIT_HASH__: gitInfo.commitHash,
  __GIT_COMMIT_DATE__: gitInfo.commitDate,
});

export default defineConfig(({ command, mode }) => {
  const apiKey = process.env.OPENSUBTITLES_API_KEY;
  if (command === 'build' && !apiKey?.trim()) {
    throw new Error(
      'Set OPENSUBTITLES_API_KEY in the environment before building Take.'
    );
  }

  const __OPENSUBTITLES_API_KEY__ =
    apiKey ??
    (command === 'serve'
      ? loadEnv(mode, process.cwd(), 'OPENSUBTITLES_API_KEY')
          .OPENSUBTITLES_API_KEY
      : undefined);

  return {
    main: {
      envFile: false,
      define: {
        ...buildDefines,
        ...define({
          __OPENSUBTITLES_API_KEY__,
        }),
      },
      resolve: { alias: nodeAliases },
      build: {
        // electron-vite externalizes every package.json `dependency` from the
        // main bundle (`externalizeDeps`, default true) and emits CommonJS — an
        // ESM-only dependency then reaches the runtime through Node's
        // `require(esm)`, whose module-namespace result breaks a default import
        // (`Store is not a constructor`). Bundling such packages instead keeps a
        // plain `import X from '…'` working: list every ESM-only main dependency
        // here (see AGENTS.md roadmap 3.17).
        externalizeDeps: { exclude: ['electron-store'] },
      },
    },
    preload: {
      envFile: false,
      resolve: { alias: nodeAliases },
      define: buildDefines,
    },
    renderer: {
      envFile: false,
      resolve: {
        alias: {
          '@renderer': resolve('src/renderer'),
          '@shared': resolve('src/shared'),
        },
      },
      plugins: [react(), tailwindcss()],
    },
  };
});
