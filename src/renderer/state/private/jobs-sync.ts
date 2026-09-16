import { getDefaultStore } from 'jotai';
import type { PrimitiveAtom } from 'jotai';

import { onApiEvent } from '@renderer/api';
import type { Job } from '@shared/jobs';

/**
 * Mirrors the main process's job list into the renderer (roadmap 5.3): the
 * `jobs.changed` push event upserts a job's FULL snapshot (a new job goes
 * on top — the list is newest first; a known id is replaced in place, so
 * unchanged jobs keep their references and only the affected card
 * re-renders), and `jobs.removed` drops it. Writes the atom through the
 * default jotai store from OUTSIDE React — the shape the mock runner had
 * before it (see "State management" in AGENTS.md). Requires the app to use
 * jotai's default store (no `<Provider>`).
 *
 * @param jobsAtom - The job-list atom to keep in sync.
 * @param forget - Called with each removed id, for per-id caches (the job atom family).
 * @returns A function that stops mirroring.
 */
export function startJobsSync(
  jobsAtom: PrimitiveAtom<readonly Job[]>,
  forget: (id: string) => void
): () => void {
  const store = getDefaultStore();

  const stopChanged = onApiEvent('jobs.changed', (job) => {
    const jobs = store.get(jobsAtom);
    const index = jobs.findIndex((entry) => entry.id === job.id);
    store.set(jobsAtom, index === -1 ? [job, ...jobs] : jobs.with(index, job));
  });

  const stopRemoved = onApiEvent('jobs.removed', ({ id }) => {
    store.set(
      jobsAtom,
      store.get(jobsAtom).filter((job) => job.id !== id)
    );
    forget(id);
  });

  return () => {
    stopChanged();
    stopRemoved();
  };
}
