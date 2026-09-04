import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * Creates a fresh, empty user-data directory for one app launch — under the
 * OS temp dir, which owns its cleanup. See {@link launchArgs}.
 *
 * @returns The new directory's absolute path.
 */
export async function createUserDataDir(): Promise<string> {
  return mkdtemp(join(tmpdir(), 'electron-sub-app-e2e-'));
}

/**
 * Launch arguments for `electron.launch`: the package root (so Electron
 * reads package.json's main entry) plus an isolated user-data directory.
 * Settings live on disk there (`settings.json`, via `electron-store` — see
 * AGENTS.md "State management"), so without the isolation one run's choices
 * (theme, default layout) would leak into the next run — and into the
 * developer's own `npm run dev` data, which shares the default directory.
 *
 * @param userDataDir - The directory to use (from {@link createUserDataDir});
 *   pass the same one to a second launch to test persistence across restarts.
 * @returns The `args` array for `electron.launch`.
 */
export function launchArgs(userDataDir: string): string[] {
  return ['.', `--user-data-dir=${userDataDir}`];
}
