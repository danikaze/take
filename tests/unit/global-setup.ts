import { mkdir, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import type { TestProject } from 'vitest/node';

import { TEMP_FOLDER_NAME } from '@shared/constants';

/** Whether a process with this id is still running. */
function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // EPERM: it exists, it just isn't ours to signal.
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/**
 * The unit-test run's temp folder: every directory a test creates
 * (`createTempDir`, `tests/unit/helpers/temp-dir.ts`) lives in
 * `<temp>/take-media-tool/unit/<pid>/` and goes when the run ends — the
 * run's own folder, so two runs at once (a watcher next to the pre-push
 * hook) never delete each other's. A run killed before its teardown leaves its folder
 * behind; the next run deletes the folders whose process is gone.
 *
 * @param project - The test project, which hands the folder to the tests.
 * @returns The teardown, deleting the run's folder.
 */
export default async function setup(
  project: TestProject
): Promise<() => Promise<void>> {
  const unitRoot = path.join(tmpdir(), TEMP_FOLDER_NAME, 'unit');
  await mkdir(unitRoot, { recursive: true });
  for (const name of await readdir(unitRoot)) {
    const pid = Number(name);
    if (!Number.isInteger(pid) || pid === process.pid || isRunning(pid)) {
      continue;
    }
    await rm(path.join(unitRoot, name), { recursive: true, force: true });
  }
  const runRoot = path.join(unitRoot, String(process.pid));
  await mkdir(runRoot, { recursive: true });
  project.provide('tempRoot', runRoot);
  return async () => {
    await rm(runRoot, { recursive: true, force: true });
  };
}
