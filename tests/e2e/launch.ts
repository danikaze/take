import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { AppSettings } from '@shared/api';

import { createTempDir } from './temp-dir';

/**
 * Creates a fresh, empty user-data directory for one app launch — in the
 * e2e temp folder, emptied when the next run starts (`temp-dir.ts`). See
 * {@link launchArgs}. A `seed`
 * pre-writes `settings.json` with those values, as if a previous run had
 * stored them — how a spec puts the app in a state it can't reach through
 * the UI on every machine (the ffmpeg-unavailable flows: bogus binary paths
 * fail their probe wherever the suite runs).
 *
 * @param seed - Settings to store before the app starts; the rest default.
 * @returns The new directory's absolute path.
 */
export async function createUserDataDir(
  seed?: Partial<AppSettings>
): Promise<string> {
  const directory = await createTempDir('user-data');
  if (seed) {
    await writeFile(join(directory, 'settings.json'), JSON.stringify(seed));
  }
  return directory;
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
