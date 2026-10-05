import { mkdir, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { TEMP_FOLDER_NAME } from '@shared/constants';

/**
 * The e2e suite's temp folder, `<temp>/take-media-tool/e2e/` (see
 * `TEMP_FOLDER_NAME`): the launches' user-data dirs, dropped files, copies
 * of assets. Emptied at the START of every run (`global-setup.ts`), not
 * after each test — on Windows a just-closed app can still hold its profile
 * for a moment — so the last run's leftovers stay for a post-mortem until
 * the next run.
 */
export const E2E_TEMP_ROOT = path.join(tmpdir(), TEMP_FOLDER_NAME, 'e2e');

/**
 * Creates a fresh, empty directory in the e2e temp folder (see
 * {@link E2E_TEMP_ROOT}).
 *
 * @param prefix - What the directory is for (`user-data`, `drop`, `jobs`); a
 *   random suffix keeps every call's directory apart.
 * @returns The new directory's absolute path.
 */
export async function createTempDir(prefix: string): Promise<string> {
  await mkdir(E2E_TEMP_ROOT, { recursive: true });
  return mkdtemp(path.join(E2E_TEMP_ROOT, `${prefix}-`));
}
