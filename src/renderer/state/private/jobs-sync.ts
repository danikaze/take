import { getDefaultStore } from 'jotai';
import type { PrimitiveAtom } from 'jotai';

import { onApiEvent } from '@renderer/api';
import type { Job, Run } from '@shared/jobs';

/**
 * Mirrors the main process's jobs AND runs into the renderer (roadmap
 * 5.3/5.12): a `jobs.changed`/`jobs.runChanged` push event upserts the
 * FULL snapshot (a new entry goes on top — the lists are newest first; a
 * known id is replaced in place, so unchanged entries keep their references
 * and only the affected card re-renders), and `jobs.removed`/
 * `jobs.runRemoved` drop it. Writes the atoms through the default jotai
 * store from OUTSIDE React (see "State management" in AGENTS.md). Requires
 * the app to use jotai's default store (no `<Provider>`).
 *
 * @param jobsAtom - The job-list atom to keep in sync.
 * @param runsAtom - The run-list atom to keep in sync.
 * @param forgetJob - Called with each removed job id, for per-id caches.
 * @param forgetRun - Called with each removed run id, for per-id caches.
 * @returns A function that stops mirroring.
 */
export function startJobsSync(
  jobsAtom: PrimitiveAtom<readonly Job[]>,
  runsAtom: PrimitiveAtom<readonly Run[]>,
  forgetJob: (id: string) => void,
  forgetRun: (id: string) => void
): () => void {
  const store = getDefaultStore();

  /** Upserts `entry` into the newest-first list of `listAtom`. */
  function upsert<T extends { id: string }>(
    listAtom: PrimitiveAtom<readonly T[]>,
    entry: T
  ): void {
    const list = store.get(listAtom);
    const index = list.findIndex((candidate) => candidate.id === entry.id);
    store.set(
      listAtom,
      index === -1 ? [entry, ...list] : list.with(index, entry)
    );
  }

  /** Drops the entry with `id` from `listAtom`. */
  function drop<T extends { id: string }>(
    listAtom: PrimitiveAtom<readonly T[]>,
    id: string
  ): void {
    store.set(
      listAtom,
      store.get(listAtom).filter((entry) => entry.id !== id)
    );
  }

  const stops = [
    onApiEvent('jobs.changed', (job) => upsert(jobsAtom, job)),
    onApiEvent('jobs.removed', ({ id }) => {
      drop(jobsAtom, id);
      forgetJob(id);
    }),
    onApiEvent('jobs.order', (ids) => {
      const positions = new Map(ids.map((id, index) => [id, index]));
      store.set(jobsAtom, (jobs) =>
        jobs.toSorted(
          (a, b) => (positions.get(b.id) ?? -1) - (positions.get(a.id) ?? -1)
        )
      );
    }),
    onApiEvent('jobs.runChanged', (run) => upsert(runsAtom, run)),
    onApiEvent('jobs.runRemoved', ({ id }) => {
      drop(runsAtom, id);
      forgetRun(id);
    }),
  ];

  return () => {
    for (const stop of stops) stop();
  };
}
