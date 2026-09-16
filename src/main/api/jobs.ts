import { app } from 'electron';

import { createJobManager, MOCK_JOBS } from '@main/jobs';
import type { JobManager } from '@main/jobs';
import type { AppApi } from '@shared/api';
import { isJobSpec, isJobType } from '@shared/jobs';

import { emitApiEvent } from './events';

/**
 * The one job manager of the process (see `src/main/jobs`), created on first
 * use — like the settings store — and forwarding every change to the
 * renderer as `jobs.changed`/`jobs.removed` push events, so the renderer's
 * `state/jobs.ts` can mirror the list (roadmap 5.3). Non-packaged runs (dev,
 * the e2e's unpacked build) start with the mock seed jobs — the same
 * `app.isPackaged` gate as every other mock entry point (roadmap 3.13/3.14).
 */
let manager: JobManager | undefined;

/** The manager, created on first use (see {@link manager}). */
function getManager(): JobManager {
  if (manager) return manager;
  manager = createJobManager({
    initialJobs: app.isPackaged ? [] : MOCK_JOBS,
  });
  manager.on('changed', (job) => emitApiEvent('jobs.changed', job));
  manager.on('removed', (id) => emitApiEvent('jobs.removed', { id }));
  return manager;
}

/** IPC arguments are untrusted: a job id is a non-empty string. */
function assertJobId(id: unknown): asserts id is string {
  if (typeof id !== 'string' || id === '') {
    throw new Error(`Invalid job id: ${JSON.stringify(id)}`);
  }
}

/**
 * Implementations of the `jobs` API namespace (contract in
 * `src/shared/api/jobs.ts`) over the job manager. Thin by design: validate
 * the untrusted arguments, forward to the manager, return plain data — the
 * resulting state reaches the renderer as events, not as return values.
 * Typing the object as `AppApi['jobs']` keeps it in sync with the contract.
 */
export const jobsHandlers: AppApi['jobs'] = {
  async list() {
    return getManager().list();
  },

  async create(type, spec) {
    if (!isJobType(type) || !isJobSpec(type, spec)) {
      throw new Error(
        `Invalid job: ${JSON.stringify(type)} ${JSON.stringify(spec)}`
      );
    }
    return getManager().create(type, spec);
  },

  async run(id) {
    assertJobId(id);
    getManager().run(id);
  },

  async runAll() {
    getManager().runAll();
  },

  async cancel(id) {
    assertJobId(id);
    getManager().cancel(id);
  },

  async discard(id) {
    assertJobId(id);
    getManager().discard(id);
  },

  async dismissDone() {
    getManager().dismissDone();
  },
};
