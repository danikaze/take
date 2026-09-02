import { getDefaultStore } from 'jotai';
import type { PrimitiveAtom } from 'jotai';

import type { Job } from '@renderer/shared/jobs';
import { formatTimecode } from '@shared/utils/format';

import { readSetting } from '../settings';

/** Milliseconds between fake progress ticks. */
const TICK_MS = 300;

/** Fields the runner may change on a job (shared by every variant). */
type JobPatch = Partial<
  Pick<Job, 'status' | 'progress' | 'log' | 'error' | 'elapsed'>
>;

/** What {@link createFakeJobRunner} returns. */
export type FakeJobRunner = {
  /**
   * Moves a job into `running` — or `queued` when the "max parallel jobs"
   * setting's cap is reached — and fakes its progress to `done`. Works from
   * `pending`, `failed` (retry), and `queued` (promotion).
   */
  start: (id: string) => void;
  /** Stops a running job and returns it to `pending`. */
  cancel: (id: string) => void;
  /** Clears a job's progress ticker without touching state (for discards). */
  stopTicking: (id: string) => void;
  /** Starts queued jobs while there is capacity, oldest first. */
  promoteQueued: () => void;
};

/**
 * The mock job engine (roadmap step 3): drives `pending → running → done`
 * with fake progress and ffmpeg-ish log lines. It deliberately writes to the
 * jobs atom through the default jotai store from OUTSIDE React — the exact
 * shape of the IPC progress listeners that replace it in step 5 (see "State
 * management" in AGENTS.md). Requires the app to use jotai's default store
 * (no `<Provider>`).
 *
 * @param jobsAtom - The job-list atom the runner reads and updates.
 * @returns The runner's actions ({@link FakeJobRunner}).
 */
export function createFakeJobRunner(
  jobsAtom: PrimitiveAtom<readonly Job[]>
): FakeJobRunner {
  const store = getDefaultStore();
  const tickers = new Map<string, ReturnType<typeof setInterval>>();
  const startedAt = new Map<string, number>();

  const findJob = (id: string): Job | undefined =>
    store.get(jobsAtom).find((job) => job.id === id);

  const patchJob = (id: string, patch: JobPatch): void => {
    store.set(
      jobsAtom,
      store
        .get(jobsAtom)
        .map((job) => (job.id === id ? { ...job, ...patch } : job))
    );
  };

  const runningCount = (): number =>
    store.get(jobsAtom).filter((job) => job.status === 'running').length;

  /** One fake ffmpeg progress line for the collapsible log. */
  const progressLine = (job: Job, progress: number): string => {
    const fraction = progress / 100;
    const kilobytes = Math.round(fraction * 364_544);
    const time = formatTimecode(fraction * (job.source.duration ?? 0));
    return `size=${String(kilobytes).padStart(8)}kB time=${time} speed=31.2x`;
  };

  const appendLog = (job: Job, line: string): string =>
    job.log ? `${job.log}\n${line}` : line;

  function stopTicking(id: string): void {
    const ticker = tickers.get(id);
    if (ticker !== undefined) clearInterval(ticker);
    tickers.delete(id);
    startedAt.delete(id);
  }

  function finish(id: string): void {
    const job = findJob(id);
    const elapsedMs = Date.now() - (startedAt.get(id) ?? Date.now());
    stopTicking(id);
    patchJob(id, {
      status: 'done',
      progress: undefined,
      elapsed: Math.round(elapsedMs / 100) / 10,
      log: job && appendLog(job, `${job.outputName}: done`),
    });
    promoteQueued();
  }

  function tick(id: string): void {
    const job = findJob(id);
    if (!job || job.status !== 'running') return stopTicking(id);
    const progress = Math.min(
      100,
      (job.progress ?? 0) + 8 + Math.random() * 10
    );
    if (progress >= 100) return finish(id);
    patchJob(id, {
      progress,
      log: appendLog(job, progressLine(job, progress)),
    });
  }

  function start(id: string): void {
    const job = findJob(id);
    if (!job || job.status === 'running' || job.status === 'done') return;
    if (runningCount() >= readSetting('maxParallelJobs')) {
      patchJob(id, { status: 'queued', error: undefined });
      return;
    }
    startedAt.set(id, Date.now());
    patchJob(id, {
      status: 'running',
      progress: 0,
      error: undefined,
      log: undefined,
    });
    tickers.set(
      id,
      setInterval(() => tick(id), TICK_MS)
    );
  }

  function cancel(id: string): void {
    stopTicking(id);
    patchJob(id, { status: 'pending', progress: undefined });
    promoteQueued();
  }

  function promoteQueued(): void {
    while (runningCount() < readSetting('maxParallelJobs')) {
      // The list is newest-first, so the LAST queued job is the oldest.
      const next = store
        .get(jobsAtom)
        .findLast((job) => job.status === 'queued');
      if (!next) return;
      start(next.id);
    }
  }

  return { start, cancel, stopTicking, promoteQueued };
}
