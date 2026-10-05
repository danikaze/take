import { rm } from 'node:fs/promises';

import { E2E_TEMP_ROOT } from './temp-dir';

/**
 * Empties the e2e temp folder (`E2E_TEMP_ROOT`) before the run: what the
 * previous run left — user-data dirs, dropped files, asset copies — goes
 * now, so the suite never piles folders up, yet a failed run's leftovers
 * stay inspectable until the next one. A folder some stray process still
 * holds is retried briefly, then left for the next run.
 */
export default async function globalSetup(): Promise<void> {
  await rm(E2E_TEMP_ROOT, {
    recursive: true,
    force: true,
    maxRetries: 3,
    retryDelay: 200,
  }).catch((error: unknown) => {
    console.warn(`Could not empty ${E2E_TEMP_ROOT}:`, error);
  });
}
