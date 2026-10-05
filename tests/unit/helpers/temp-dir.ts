import { mkdtemp } from 'node:fs/promises';
import path from 'node:path';

import { inject } from 'vitest';

declare module 'vitest' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- must be an interface to merge with vitest's ProvidedContext
  export interface ProvidedContext {
    /**
     * This run's temp folder (`<temp>/take-media-tool/unit/<pid>`),
     * created by `tests/unit/global-setup.ts` and deleted when the run
     * ends.
     */
    tempRoot: string;
  }
}

/**
 * This unit-test run's temp folder — under
 * `<temp>/take-media-tool/unit/` (see `TEMP_FOLDER_NAME`), deleted with
 * everything in it when the run ends (`tests/unit/global-setup.ts`). For a path that must NOT exist, join a
 * name onto it; for a directory, use {@link createTempDir}.
 *
 * @returns The run folder's absolute path.
 */
export function tempRoot(): string {
  return inject('tempRoot');
}

/**
 * Creates a fresh, empty directory for a test inside this run's temp folder
 * (see {@link tempRoot}) — no test cleans up after itself; the run does.
 *
 * @param prefix - What the directory is for (`logs`, `proxies`, …); a
 *   random suffix keeps every call's directory apart.
 * @returns The new directory's absolute path.
 */
export function createTempDir(prefix: string): Promise<string> {
  return mkdtemp(path.join(tempRoot(), `${prefix}-`));
}
