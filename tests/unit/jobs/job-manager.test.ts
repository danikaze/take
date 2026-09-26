import { beforeEach, describe, expect, it, vi } from 'vitest';

import { FfmpegError } from '@main/ffmpeg';
import type {
  ExecuteRunOptions,
  ExecuteRunResult,
  RunPlan,
} from '@main/ffmpeg';
import {
  createJobManager,
  LOG_TAIL_LINES,
  NO_FFMPEG_EXCERPT,
  RUN_UPDATE_INTERVAL,
} from '@main/jobs';
import type { JobManager, JobManagerOptions, RunBinaries } from '@main/jobs';
import type { Job } from '@shared/jobs';
import type { FileDescriptor, StreamDescriptor } from '@shared/media';

const FFMPEG: RunBinaries = { ffmpeg: '/opt/ffmpeg' };

const SOURCE: FileDescriptor = {
  path: '/media/sample.mkv',
  name: 'sample.mkv',
};
const OTHER_SOURCE: FileDescriptor = {
  path: '/media/other.mkv',
  name: 'other.mkv',
};
const ENG_SUBTITLE: StreamDescriptor = {
  index: 4,
  type: 'subtitle',
  codec: 'srt',
  language: 'eng',
};
const JPN_AUDIO: StreamDescriptor = { index: 1, type: 'audio', codec: 'aac' };
const EXTERNAL_SUBTITLE: FileDescriptor = {
  path: '/media/sample.forced.eng.srt',
  name: 'sample.forced.eng.srt',
};

/** Deterministic ids: `id-1`, `id-2`, … */
function sequentialIds(): () => string {
  let next = 0;
  return () => `id-${++next}`;
}

/** The statuses of every listed job, oldest first. */
const statuses = (manager: JobManager): string[] =>
  manager.list().map((job) => job.status);

/** One call the fake executor received, with the handles to drive it. */
type FakeRun = {
  /** What the manager asked to run. */
  binaries: RunBinaries;
  /** The plan it built. */
  plan: RunPlan;
  /** The cancellation and the callbacks. */
  options: ExecuteRunOptions;
  /** Settles the run with a result. */
  resolve(result: ExecuteRunResult): void;
  /** Settles the run with a throw (a `cancelled` error, or a crash). */
  reject(error: unknown): void;
};

/** What {@link fakeExecutor} returns. */
type FakeExecutor = {
  /** The executor to inject. */
  execute: JobManagerOptions['execute'];
  /** Every call so far, in order. */
  runs: FakeRun[];
  /** Waits until `count` runs were started. */
  started(count: number): Promise<FakeRun>;
};

/**
 * A controllable stand-in for layer A's `executeRun`: every call records
 * its arguments and hangs until the test settles it — so a run "stays
 * running" exactly as long as the test wants, and its cancellation is
 * observable through the signal.
 */
function fakeExecutor(): FakeExecutor {
  const runs: FakeRun[] = [];
  return {
    runs,
    execute: (binaries, plan, options) =>
      new Promise<ExecuteRunResult>((resolve, reject) => {
        runs.push({ binaries, plan, options, resolve, reject });
      }),
    started: (count) =>
      vi.waitFor(() => {
        const run = runs[count - 1];
        expect(run).toBeDefined();
        return run as FakeRun;
      }),
  };
}

/** A done result with one output. */
const done = (outputPath: string, size = 100): ExecuteRunResult => ({
  ok: true,
  value: { outputs: [{ outputPath, size }] },
});

/** A manager over the fake executor and a resolving ffmpeg, unless overridden. */
function create(
  executor: FakeExecutor,
  options: Partial<JobManagerOptions> = {}
): JobManager {
  return createJobManager({
    newId: sequentialIds(),
    binaries: async () => FFMPEG,
    execute: executor.execute,
    ...options,
  });
}

describe('createJobManager', () => {
  let manager: JobManager;
  let executor: FakeExecutor;

  beforeEach(() => {
    executor = fakeExecutor();
    manager = create(executor);
  });

  describe('create', () => {
    it('adds a pending job, oldest first, with a derived output path', () => {
      const extract = manager.create('extract-stream', {
        source: SOURCE,
        stream: ENG_SUBTITLE,
      });
      const remove = manager.create('remove-stream', {
        source: SOURCE,
        stream: JPN_AUDIO,
      });

      expect(extract).toMatchObject({
        id: 'id-1',
        type: 'extract-stream',
        status: 'pending',
        input: { source: SOURCE, stream: ENG_SUBTITLE },
      });
      expect(extract.input.outputPath).toBe('/media/sample.eng.srt');
      expect(remove.input.outputPath).toBe('/media/sample.edited.mkv');
      expect(manager.list().map((job) => job.id)).toEqual(['id-1', 'id-2']);
    });

    it('labels an extract by stream type + index when the stream has no language', () => {
      const job = manager.create('extract-stream', {
        source: SOURCE,
        stream: JPN_AUDIO,
      });
      expect(job.input.outputPath).toBe('/media/sample.audio1.mka');
    });

    it('gives two untagged streams of the same type different output paths', () => {
      const first = manager.create('extract-stream', {
        source: SOURCE,
        stream: JPN_AUDIO,
      });
      const second = manager.create('extract-stream', {
        source: SOURCE,
        stream: { ...JPN_AUDIO, index: 2 },
      });
      expect(first.input.outputPath).not.toBe(second.input.outputPath);
    });

    it('emits the new snapshot', () => {
      const changed = vi.fn();
      manager.on('changed', changed);
      const job = manager.create('add-stream', {
        source: SOURCE,
        file: EXTERNAL_SUBTITLE,
      });
      expect(changed).toHaveBeenCalledExactlyOnceWith(job);
    });
  });

  describe('create (idempotent staging)', () => {
    it('returns the active job already staging the same change, emitting nothing', () => {
      const first = manager.create('remove-stream', {
        source: SOURCE,
        stream: JPN_AUDIO,
      });
      const changed = vi.fn();
      manager.on('changed', changed);

      const again = manager.create('remove-stream', {
        source: SOURCE,
        stream: { ...JPN_AUDIO, title: 'same index, different snapshot' },
      });

      expect(again).toBe(first);
      expect(changed).not.toHaveBeenCalled();
      expect(manager.list()).toHaveLength(1);
    });

    it('keys an add-stream job by the added file, on the same source', () => {
      const first = manager.create('add-stream', {
        source: SOURCE,
        file: EXTERNAL_SUBTITLE,
      });
      const again = manager.create('add-stream', {
        source: SOURCE,
        file: EXTERNAL_SUBTITLE,
      });
      const otherFile = manager.create('add-stream', {
        source: SOURCE,
        file: { path: '/media/other.srt', name: 'other.srt' },
      });

      expect(again).toBe(first);
      expect(otherFile).not.toBe(first);
      expect(manager.list()).toHaveLength(2);
    });

    it('stages a different stream, or the same stream of another source, separately', () => {
      manager.create('remove-stream', { source: SOURCE, stream: JPN_AUDIO });
      manager.create('remove-stream', { source: SOURCE, stream: ENG_SUBTITLE });
      manager.create('remove-stream', {
        source: OTHER_SOURCE,
        stream: JPN_AUDIO,
      });

      expect(manager.list()).toHaveLength(3);
    });

    it('still deduplicates while the staged job is queued or running', () => {
      const remove = manager.create('remove-stream', {
        source: SOURCE,
        stream: JPN_AUDIO,
      });
      manager.run(remove.id);

      const again = manager.create('remove-stream', {
        source: SOURCE,
        stream: JPN_AUDIO,
      });

      expect(again.id).toBe(remove.id);
      expect(manager.list()).toHaveLength(1);
    });

    it('lets the same change be staged again once the previous job is gone or finished', () => {
      const done: Job = {
        id: 'done',
        type: 'remove-stream',
        status: 'done',
        input: {
          source: SOURCE,
          stream: JPN_AUDIO,
          outputPath: '/media/sample.edited.mkv',
        },
      };
      manager = create(executor, {
        initialJobs: [done, { ...done, id: 'failed', status: 'failed' }],
      });

      const fresh = manager.create('remove-stream', {
        source: SOURCE,
        stream: JPN_AUDIO,
      });
      manager.discard(fresh.id);
      const afterDiscard = manager.create('remove-stream', {
        source: SOURCE,
        stream: JPN_AUDIO,
      });

      expect(fresh.id).toBe('id-1');
      expect(afterDiscard.id).toBe('id-2');
      expect(manager.list().map((job) => job.id)).toEqual([
        'done',
        'failed',
        'id-2',
      ]);
    });

    it('never deduplicates extract jobs', () => {
      manager.create('extract-stream', {
        source: SOURCE,
        stream: ENG_SUBTITLE,
      });
      manager.create('extract-stream', {
        source: SOURCE,
        stream: ENG_SUBTITLE,
      });

      expect(manager.list()).toHaveLength(2);
    });
  });

  describe('run', () => {
    it('runs a pending job when nothing runs, and queues the next one', () => {
      const first = manager.create('extract-stream', {
        source: SOURCE,
        stream: ENG_SUBTITLE,
      });
      const second = manager.create('extract-stream', {
        source: SOURCE,
        stream: JPN_AUDIO,
      });

      manager.run(first.id);
      manager.run(second.id);

      expect(statuses(manager)).toEqual(['running', 'queued']);
      const [running, queued] = manager.list();
      expect(running?.runId).toBeDefined();
      expect(queued?.runId).toBeDefined();
      expect(running?.runId).not.toBe(queued?.runId);
    });

    it('ignores jobs that are not pending or failed, and unknown ids', () => {
      const job = manager.create('extract-stream', {
        source: SOURCE,
        stream: ENG_SUBTITLE,
      });
      manager.run(job.id);
      const changed = vi.fn();
      manager.on('changed', changed);

      manager.run(job.id);
      manager.run('nope');

      expect(changed).not.toHaveBeenCalled();
      expect(statuses(manager)).toEqual(['running']);
    });

    it('re-runs a failed job, clearing its error, log and progress', () => {
      const failed: Job = {
        id: 'seed',
        type: 'extract-stream',
        status: 'failed',
        input: {
          source: SOURCE,
          stream: ENG_SUBTITLE,
          outputPath: '/media/sample.eng.srt',
        },
        error: { kind: 'exit', exitCode: 1, excerpt: 'boom' },
        log: 'boom',
      };
      manager = create(executor, { initialJobs: [failed] });

      manager.run('seed');

      expect(manager.list()[0]).toMatchObject({
        status: 'running',
        runId: 'id-1',
        error: undefined,
        log: undefined,
        progress: undefined,
      });
    });

    it('runs structural jobs on the same source as ONE run', () => {
      const remove = manager.create('remove-stream', {
        source: SOURCE,
        stream: JPN_AUDIO,
      });
      const add = manager.create('add-stream', {
        source: SOURCE,
        file: EXTERNAL_SUBTITLE,
      });
      const extractSameSource = manager.create('extract-stream', {
        source: SOURCE,
        stream: ENG_SUBTITLE,
      });
      const removeOtherSource = manager.create('remove-stream', {
        source: OTHER_SOURCE,
        stream: JPN_AUDIO,
      });

      manager.run(remove.id);

      const byId = new Map(manager.list().map((job) => [job.id, job]));
      expect(byId.get(remove.id)?.status).toBe('running');
      expect(byId.get(add.id)?.status).toBe('running');
      expect(byId.get(add.id)?.runId).toBe(byId.get(remove.id)?.runId);
      expect(byId.get(extractSameSource.id)?.status).toBe('pending');
      expect(byId.get(removeOtherSource.id)?.status).toBe('pending');
    });

    it('recompiles a failed structural sibling into the group on retry', () => {
      const failed: Job = {
        id: 'failed-remove',
        type: 'remove-stream',
        status: 'failed',
        input: {
          source: SOURCE,
          stream: JPN_AUDIO,
          outputPath: '/media/sample.edited.mkv',
        },
        error: { kind: 'exit', exitCode: 1, excerpt: 'boom' },
      };
      manager = create(executor, { initialJobs: [failed] });
      const add = manager.create('add-stream', {
        source: SOURCE,
        file: EXTERNAL_SUBTITLE,
      });

      manager.run(add.id);

      expect(statuses(manager)).toEqual(['running', 'running']);
      const [first, second] = manager.list();
      expect(first?.runId).toBe(second?.runId);
    });

    it('leaves a sibling that is already queued in its own run', () => {
      const blocker = manager.create('extract-stream', {
        source: OTHER_SOURCE,
        stream: ENG_SUBTITLE,
      });
      const remove = manager.create('remove-stream', {
        source: SOURCE,
        stream: JPN_AUDIO,
      });
      manager.run(blocker.id);
      manager.run(remove.id);
      const add = manager.create('add-stream', {
        source: SOURCE,
        file: EXTERNAL_SUBTITLE,
      });

      manager.run(add.id);

      expect(statuses(manager)).toEqual(['running', 'queued', 'queued']);
      const [, queuedRemove, queuedAdd] = manager.list();
      expect(queuedRemove?.runId).not.toBe(queuedAdd?.runId);
    });
  });

  describe('runAll', () => {
    it('runs every pending job oldest first: one running, the rest queued', () => {
      manager.create('extract-stream', {
        source: SOURCE,
        stream: ENG_SUBTITLE,
      });
      manager.create('remove-stream', { source: SOURCE, stream: JPN_AUDIO });
      manager.create('add-stream', { source: SOURCE, file: EXTERNAL_SUBTITLE });

      manager.runAll();

      expect(statuses(manager)).toEqual(['running', 'queued', 'queued']);
      const [, remove, add] = manager.list();
      expect(remove?.runId).toBe(add?.runId);
    });
  });

  describe('cancel', () => {
    it('returns the whole run to pending and promotes the oldest queued run', () => {
      const remove = manager.create('remove-stream', {
        source: SOURCE,
        stream: JPN_AUDIO,
      });
      const add = manager.create('add-stream', {
        source: SOURCE,
        file: EXTERNAL_SUBTITLE,
      });
      const extract = manager.create('extract-stream', {
        source: SOURCE,
        stream: ENG_SUBTITLE,
      });
      manager.run(remove.id);
      manager.run(extract.id);
      expect(statuses(manager)).toEqual(['running', 'running', 'queued']);

      manager.cancel(add.id);

      expect(statuses(manager)).toEqual(['pending', 'pending', 'running']);
      const [first, second] = manager.list();
      expect(first?.runId).toBeUndefined();
      expect(second?.runId).toBeUndefined();
    });

    it('ignores pending, finished and unknown jobs', () => {
      const pending = manager.create('extract-stream', {
        source: SOURCE,
        stream: ENG_SUBTITLE,
      });
      const changed = vi.fn();
      manager.on('changed', changed);

      manager.cancel(pending.id);
      manager.cancel('nope');

      expect(changed).not.toHaveBeenCalled();
    });

    it('promotes queued runs in the order they were queued, not job creation order', () => {
      const blocker = manager.create('extract-stream', {
        source: SOURCE,
        stream: JPN_AUDIO,
      });
      const a = manager.create('extract-stream', {
        source: SOURCE,
        stream: { ...JPN_AUDIO, index: 2 },
      });
      const b = manager.create('extract-stream', {
        source: SOURCE,
        stream: { ...JPN_AUDIO, index: 3 },
      });
      manager.run(blocker.id);
      // `b` is queued BEFORE `a`, even though `a` was created first.
      manager.run(b.id);
      manager.run(a.id);
      expect(statuses(manager)).toEqual(['running', 'queued', 'queued']);

      manager.cancel(blocker.id);

      const [, jobA, jobB] = manager.list();
      expect(jobB?.status).toBe('running');
      expect(jobA?.status).toBe('queued');
    });
  });

  describe('discard', () => {
    it('removes the job and emits its id', () => {
      const job = manager.create('extract-stream', {
        source: SOURCE,
        stream: ENG_SUBTITLE,
      });
      const removed = vi.fn();
      manager.on('removed', removed);

      manager.discard(job.id);

      expect(manager.list()).toEqual([]);
      expect(removed).toHaveBeenCalledExactlyOnceWith(job.id);
    });

    it('cancels a running job’s run first, so its siblings return to pending', () => {
      const remove = manager.create('remove-stream', {
        source: SOURCE,
        stream: JPN_AUDIO,
      });
      const add = manager.create('add-stream', {
        source: SOURCE,
        file: EXTERNAL_SUBTITLE,
      });
      const extract = manager.create('extract-stream', {
        source: SOURCE,
        stream: ENG_SUBTITLE,
      });
      manager.run(remove.id);
      manager.run(extract.id);

      manager.discard(remove.id);

      expect(manager.list().map((job) => job.id)).toEqual([add.id, extract.id]);
      expect(statuses(manager)).toEqual(['pending', 'running']);
    });

    it('ignores an unknown id', () => {
      const removed = vi.fn();
      manager.on('removed', removed);
      manager.discard('nope');
      expect(removed).not.toHaveBeenCalled();
    });
  });

  describe('dismissDone', () => {
    it('removes only the done jobs', () => {
      const done: Job = {
        id: 'done',
        type: 'extract-stream',
        status: 'done',
        input: {
          source: SOURCE,
          stream: ENG_SUBTITLE,
          outputPath: '/media/sample.eng.srt',
        },
      };
      const failed: Job = { ...done, id: 'failed', status: 'failed' };
      manager = create(executor, { initialJobs: [done, failed] });
      const pending = manager.create('remove-stream', {
        source: SOURCE,
        stream: JPN_AUDIO,
      });
      const removed = vi.fn();
      manager.on('removed', removed);

      manager.dismissDone();

      expect(manager.list().map((job) => job.id)).toEqual([
        'failed',
        pending.id,
      ]);
      expect(removed).toHaveBeenCalledExactlyOnceWith('done');
    });
  });

  describe('initialJobs', () => {
    it('restores queued/running jobs as pending — nothing was running', () => {
      const base: Job = {
        id: 'a',
        type: 'extract-stream',
        status: 'running',
        runId: 'old-run',
        progress: { percent: 40 },
        input: {
          source: SOURCE,
          stream: ENG_SUBTITLE,
          outputPath: '/media/sample.eng.srt',
        },
      };
      manager = create(executor, {
        initialJobs: [base, { ...base, id: 'b', status: 'queued' }],
      });

      expect(manager.list()).toEqual([
        { ...base, status: 'pending', runId: undefined, progress: undefined },
        {
          ...base,
          id: 'b',
          status: 'pending',
          runId: undefined,
          progress: undefined,
        },
      ]);
    });
  });

  describe('execution', () => {
    it('resolves the binary, sets the command, streams progress and log, and finishes done', async () => {
      const changed = vi.fn();
      manager.on('changed', changed);
      const job = manager.create('extract-stream', {
        source: { ...SOURCE, duration: 6023 },
        stream: ENG_SUBTITLE,
      });

      manager.run(job.id);
      const run = await executor.started(1);

      expect(run.binaries).toEqual(FFMPEG);
      expect(run.plan).toMatchObject({
        source: { path: '/media/sample.mkv', duration: 6023 },
        outputs: [
          {
            kind: 'extract',
            path: '/media/sample.eng.srt',
            streamIndex: 4,
            codec: 'srt',
          },
        ],
        overwrite: false,
      });
      expect(manager.list()[0]?.command).toBe(
        'ffmpeg -n -i /media/sample.mkv -map 0:4 -c:s srt /media/sample.eng.srt'
      );

      run.options.onProgress?.({ percent: 40, outTime: 2400 });
      run.options.onLog?.('Input #0, matroska,webm');
      run.options.onLog?.('Stream mapping:');
      run.resolve(done('/media/sample.eng.srt', 4321));
      await vi.waitFor(() => expect(manager.list()[0]?.status).toBe('done'));

      expect(manager.list()[0]).toMatchObject({
        status: 'done',
        runId: 'id-2',
        progress: { percent: 40, outTime: 2400 },
        log: 'Input #0, matroska,webm\nStream mapping:',
        result: { outputPath: '/media/sample.eng.srt', size: 4321 },
      });
      expect(manager.list()[0]?.elapsed).toBeGreaterThanOrEqual(0);
      expect(changed).toHaveBeenLastCalledWith(manager.list()[0]);
    });

    it('coalesces progress and log into one patch per interval, the latest progress winning', async () => {
      vi.useFakeTimers();
      try {
        const job = manager.create('extract-stream', {
          source: SOURCE,
          stream: ENG_SUBTITLE,
        });
        manager.run(job.id);
        // The fake timers also hold the microtasks the start goes through.
        await vi.advanceTimersByTimeAsync(0);
        const run = executor.runs[0];
        expect(run).toBeDefined();
        const changed = vi.fn();
        manager.on('changed', changed);

        run?.options.onProgress?.({ percent: 10 });
        run?.options.onProgress?.({ percent: 20 });
        run?.options.onLog?.('one');
        run?.options.onLog?.('two');
        expect(changed).not.toHaveBeenCalled();

        await vi.advanceTimersByTimeAsync(RUN_UPDATE_INTERVAL);

        expect(changed).toHaveBeenCalledTimes(1);
        expect(manager.list()[0]).toMatchObject({
          status: 'running',
          progress: { percent: 20 },
          log: 'one\ntwo',
        });
      } finally {
        vi.useRealTimers();
      }
    });

    it('keeps a bounded log tail', async () => {
      const job = manager.create('extract-stream', {
        source: SOURCE,
        stream: ENG_SUBTITLE,
      });
      manager.run(job.id);
      const run = await executor.started(1);
      for (let line = 0; line < LOG_TAIL_LINES + 5; line++) {
        run.options.onLog?.(`line ${line}`);
      }
      run.resolve(done('/media/sample.eng.srt'));
      await vi.waitFor(() => expect(manager.list()[0]?.status).toBe('done'));

      const lines = manager.list()[0]?.log?.split('\n') ?? [];
      expect(lines).toHaveLength(LOG_TAIL_LINES);
      expect(lines[0]).toBe('line 5');
    });

    it('fails a run with binary-missing when no ffmpeg resolves, without executing', async () => {
      manager = create(executor, { binaries: async () => undefined });
      const job = manager.create('extract-stream', {
        source: SOURCE,
        stream: ENG_SUBTITLE,
      });

      manager.run(job.id);
      await vi.waitFor(() => expect(manager.list()[0]?.status).toBe('failed'));

      expect(manager.list()[0]?.error).toEqual({
        kind: 'binary-missing',
        excerpt: NO_FFMPEG_EXCERPT,
      });
      expect(executor.runs).toHaveLength(0);
    });

    it('fails a run whose plan cannot be built (a bitmap subtitle extract)', async () => {
      const job = manager.create('extract-stream', {
        source: SOURCE,
        stream: { index: 5, type: 'subtitle', codec: 'hdmv_pgs_subtitle' },
      });

      manager.run(job.id);
      await vi.waitFor(() => expect(manager.list()[0]?.status).toBe('failed'));

      expect(manager.list()[0]?.error).toMatchObject({
        kind: 'exit',
        excerpt: expect.stringContaining("can't be extracted yet"),
      });
      expect(executor.runs).toHaveLength(0);
    });

    it('fails the run with the operation error, keeping the log for the card', async () => {
      const job = manager.create('extract-stream', {
        source: SOURCE,
        stream: ENG_SUBTITLE,
      });
      manager.run(job.id);
      const run = await executor.started(1);
      run.options.onLog?.('sample.eng.srt: Permission denied');
      run.resolve({
        ok: false,
        error: { kind: 'exit', exitCode: 1, excerpt: 'Permission denied' },
      });
      await vi.waitFor(() => expect(manager.list()[0]?.status).toBe('failed'));

      expect(manager.list()[0]).toMatchObject({
        error: { kind: 'exit', exitCode: 1, excerpt: 'Permission denied' },
        log: 'sample.eng.srt: Permission denied',
        command: expect.stringContaining('ffmpeg'),
      });
    });

    it('gives every job of a structural run the same command, and each its result', async () => {
      const remove = manager.create('remove-stream', {
        source: { ...SOURCE, streamCount: 6 },
        stream: JPN_AUDIO,
      });
      const add = manager.create('add-stream', {
        source: { ...SOURCE, streamCount: 6 },
        file: EXTERNAL_SUBTITLE,
      });

      manager.run(remove.id);
      const run = await executor.started(1);

      expect(run.plan.outputs).toEqual([
        {
          kind: 'edited',
          path: '/media/sample.edited.mkv',
          removedStreams: [1],
          addedStreams: [{ input: 0, streamIndex: 0 }],
          subtitleCodec: 'copy',
        },
      ]);
      const command = manager.list().find((job) => job.id === add.id)?.command;
      expect(command).toContain('-map -0:1 -map 1:0 -c copy');
      expect(manager.list().find((job) => job.id === remove.id)?.command).toBe(
        command
      );

      run.resolve(done('/media/sample.edited.mkv', 999));
      await vi.waitFor(() =>
        expect(statuses(manager)).toEqual(['done', 'done'])
      );
      for (const job of manager.list()) {
        expect(job.result).toEqual({
          outputPath: '/media/sample.edited.mkv',
          size: 999,
        });
      }
    });

    it('promotes the next queued run when one finishes', async () => {
      const first = manager.create('extract-stream', {
        source: SOURCE,
        stream: ENG_SUBTITLE,
      });
      const second = manager.create('extract-stream', {
        source: SOURCE,
        stream: JPN_AUDIO,
      });
      manager.run(first.id);
      manager.run(second.id);
      const run = await executor.started(1);
      expect(executor.runs).toHaveLength(1);

      run.resolve(done('/media/sample.eng.srt'));
      const next = await executor.started(2);

      expect(statuses(manager)).toEqual(['done', 'running']);
      expect(next.plan.outputs[0]).toMatchObject({
        path: '/media/sample.audio1.mka',
      });
    });

    it('cancel aborts the process; the late settle changes nothing, and a re-run is a new run', async () => {
      const job = manager.create('extract-stream', {
        source: SOURCE,
        stream: ENG_SUBTITLE,
      });
      manager.run(job.id);
      const run = await executor.started(1);
      expect(run.options.signal?.aborted).toBe(false);

      manager.cancel(job.id);

      expect(run.options.signal?.aborted).toBe(true);
      expect(manager.list()[0]).toMatchObject({
        status: 'pending',
        runId: undefined,
      });
      run.options.onProgress?.({ percent: 99 });
      run.reject(new FfmpegError('cancelled', 'cancelled'));
      await vi.waitFor(() => expect(manager.hasActiveRuns()).toBe(false));
      expect(manager.list()[0]).toMatchObject({
        status: 'pending',
        progress: undefined,
        error: undefined,
      });

      manager.run(job.id);
      const rerun = await executor.started(2);
      expect(manager.list()[0]?.runId).toBe('id-3');
      expect(rerun.options.signal?.aborted).toBe(false);
    });

    it('turns a crash of the operation into a failed run', async () => {
      const job = manager.create('extract-stream', {
        source: SOURCE,
        stream: ENG_SUBTITLE,
      });
      manager.run(job.id);
      const run = await executor.started(1);

      run.reject(new Error('an output must never be an input of its run'));
      await vi.waitFor(() => expect(manager.list()[0]?.status).toBe('failed'));

      expect(manager.list()[0]?.error).toEqual({
        kind: 'exit',
        excerpt: 'an output must never be an input of its run',
      });
    });

    it('drains: aborts every active run and resolves once they settled', async () => {
      const job = manager.create('extract-stream', {
        source: SOURCE,
        stream: ENG_SUBTITLE,
      });
      manager.run(job.id);
      const run = await executor.started(1);
      expect(manager.hasActiveRuns()).toBe(true);

      let drained = false;
      const draining = manager.drain().then(() => {
        drained = true;
      });
      expect(run.options.signal?.aborted).toBe(true);
      await Promise.resolve();
      expect(drained).toBe(false);

      run.reject(new FfmpegError('cancelled', 'cancelled'));
      await draining;

      expect(drained).toBe(true);
      expect(manager.hasActiveRuns()).toBe(false);
    });
  });

  describe('on', () => {
    it('stops notifying after unsubscribe', () => {
      const changed = vi.fn();
      const stop = manager.on('changed', changed);
      manager.create('extract-stream', {
        source: SOURCE,
        stream: ENG_SUBTITLE,
      });
      stop();
      manager.create('extract-stream', { source: SOURCE, stream: JPN_AUDIO });
      expect(changed).toHaveBeenCalledTimes(1);
    });
  });
});
