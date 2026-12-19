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
import type { Job, Run } from '@shared/jobs';
import type { FileDescriptor, StreamDescriptor } from '@shared/media';

const FFMPEG: RunBinaries = { ffmpeg: '/opt/ffmpeg' };
const SOURCE: FileDescriptor = {
  path: '/media/sample.mkv',
  name: 'sample.mkv',
  duration: 6023,
  streamCount: 6,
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

/** Deterministic ids: `id-1`, `id-2`, … (jobs and runs share the sequence). */
function sequentialIds(): () => string {
  let next = 0;
  return () => `id-${++next}`;
}

/** The statuses of every listed job, oldest first. */
const jobStatuses = (manager: JobManager): string[] =>
  manager.list().map((job) => job.status);

/** The statuses of every listed run, oldest first. */
const runStatuses = (manager: JobManager): string[] =>
  manager.runs().map((run) => run.status);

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

  const stage = {
    extract: (
      stream: StreamDescriptor = ENG_SUBTITLE,
      source: FileDescriptor = SOURCE
    ) => manager.create('extract-stream', { source, stream }),
    remove: (
      stream: StreamDescriptor = JPN_AUDIO,
      source: FileDescriptor = SOURCE
    ) => manager.create('remove-stream', { source, stream }),
    add: (
      file: FileDescriptor = EXTERNAL_SUBTITLE,
      source: FileDescriptor = SOURCE
    ) => manager.create('add-stream', { source, file }),
  };

  it.each(['keep', 'open', 'revert'] as const)(
    'handles %s after a mixed save',
    async (mode) => {
      const openOutput = vi.fn();
      const session = new AbortController();
      manager = create(executor, {
        workspaceSignal: () => session.signal,
        afterSave: () => mode,
        openOutput,
      });
      const add = stage.add();
      const remove = stage.remove();
      const extract = stage.extract();
      manager.run(add.runId);
      (await executor.started(1)).resolve(done(add.input.outputPath));
      await vi.waitFor(() =>
        expect(
          manager.list().filter((job) => job.status === 'done')
        ).toHaveLength(3)
      );
      expect(openOutput).toHaveBeenCalledTimes(mode === 'open' ? 1 : 0);
      if (mode === 'open')
        expect(openOutput).toHaveBeenCalledWith(
          SOURCE.path,
          add.input.outputPath
        );
      expect(manager.list().find((job) => job.id === extract.id)?.status).toBe(
        'done'
      );
      manager.dismissDone();
      expect(manager.list().map((job) => job.id)).toEqual(
        mode === 'keep' ? [add.id, remove.id] : []
      );
      expect(manager.runs()).toEqual([]);
      expect(manager.list().every((job) => job.status === 'saved')).toBe(true);
    }
  );

  it('keeps saved changes out of Run all until the revision changes', async () => {
    const session = new AbortController();
    manager = create(executor, {
      workspaceSignal: () => session.signal,
      afterSave: () => 'keep',
    });
    const add = stage.add();
    manager.runAll();
    (await executor.started(1)).resolve(done(add.input.outputPath));
    await vi.waitFor(() => expect(manager.list()[0]?.status).toBe('saved'));
    manager.dismissDone();
    manager.runAll();
    expect(manager.runs()).toEqual([]);
    const extract = stage.extract();
    expect(manager.runs()[0]?.jobIds).toEqual([extract.id]);
    manager.discard(extract.id);
    const removal = stage.remove();
    expect(manager.runs()[0]?.jobIds).toEqual([add.id, removal.id]);
    manager.discard(removal.id);
    expect(manager.runs()).toEqual([]);
    stage.remove();
    manager.runAll();
    (await executor.started(2)).resolve({
      ok: false,
      error: { kind: 'output-exists', excerpt: 'file exists' },
    });
    await vi.waitFor(() => expect(runStatuses(manager)).toEqual(['failed']));
    expect(manager.list().every((job) => job.workspaceFailure)).toBe(true);
    session.abort();
    expect(manager.list().some((job) => job.workspaceFailure)).toBe(false);
  });

  it('ignores a save after replacing the workspace', async () => {
    const session = new AbortController();
    manager = create(executor, {
      workspaceSignal: () => session.signal,
      afterSave: () => 'keep',
    });
    const add = stage.add();
    manager.run(add.runId);
    const running = await executor.started(1);
    session.abort();
    running.resolve(done(add.input.outputPath));
    await vi.waitFor(() => expect(manager.list()[0]?.status).toBe('done'));
    expect(manager.list()).toHaveLength(1);
  });

  it('restores discarded jobs with their original IDs and positions', () => {
    const first = stage.add();
    const second = stage.remove();
    const third = stage.extract();
    manager.discard(first.id);
    manager.discard(second.id);
    expect(
      manager.restorePending([
        { id: first.id, after: first },
        { id: second.id, after: second },
      ])
    ).toBe(true);
    expect(manager.list().map(({ id }) => id)).toEqual([
      first.id,
      second.id,
      third.id,
    ]);
    expect(manager.runs()[0]?.jobIds).toEqual([first.id, second.id, third.id]);
  });

  it('rejects an entire restore that touches an admitted or completed job', async () => {
    const extract = stage.extract();
    manager.run(extract.runId);
    const running = await executor.started(1);
    const pending = stage.add(EXTERNAL_SUBTITLE, OTHER_SOURCE);
    const changes = [
      { id: pending.id, before: pending },
      { id: extract.id, before: extract },
    ];
    expect(manager.restorePending(changes)).toBe(false);
    running.resolve(done('/media/sample.eng.srt', 4321));
    await vi.waitFor(() => expect(manager.list()[0]?.status).toBe('done'));
    expect(manager.restorePending(changes)).toBe(false);
    expect(manager.list()).toContainEqual(pending);
    manager.dismissDone();
    expect(manager.restorePending([{ id: extract.id, after: extract }])).toBe(
      false
    );
    expect(manager.list()).toEqual([pending]);
  });

  describe('create', () => {
    it('adds a pending job, oldest first, with a derived output path, inside a planned run', () => {
      const extract = stage.extract();
      const remove = stage.remove();

      expect(extract).toMatchObject({
        id: 'id-1',
        type: 'extract-stream',
        status: 'pending',
        runId: 'id-2',
        input: { source: SOURCE, stream: ENG_SUBTITLE },
      });
      expect(extract.input.outputPath).toBe('/media/sample.eng.srt');
      expect(remove.input.outputPath).toBe('/media/sample.edited.mkv');
      expect(remove.runId).toBe('id-2');
      expect(manager.list().map((job) => job.id)).toEqual(['id-1', 'id-3']);
    });

    it('labels an extract by stream type + index when the stream has no language', () => {
      expect(stage.extract(JPN_AUDIO).input.outputPath).toBe(
        '/media/sample.audio1.mka'
      );
    });

    it('gives two untagged streams of the same type different output paths', () => {
      const first = stage.extract(JPN_AUDIO);
      const second = stage.extract({ ...JPN_AUDIO, index: 2 });
      expect(first.input.outputPath).not.toBe(second.input.outputPath);
    });

    it('emits the run first, then the job with its run id set', () => {
      const events: string[] = [];
      manager.on('runChanged', (run) => events.push(`run:${run.id}`));
      manager.on('changed', (job) => events.push(`job:${job.id}:${job.runId}`));
      const job = stage.add();
      expect(events).toEqual(['run:id-2', 'job:id-1:id-2']);
      expect(job.runId).toBe('id-2');
    });
  });

  describe('create (idempotent staging)', () => {
    it('returns the active job already staging the same change, emitting nothing', () => {
      const first = stage.remove();
      const changed = vi.fn();
      manager.on('changed', changed);
      manager.on('runChanged', changed);

      const again = stage.remove({
        ...JPN_AUDIO,
        title: 'same index, different snapshot',
      });

      expect(again).toBe(first);
      expect(changed).not.toHaveBeenCalled();
      expect(manager.list()).toHaveLength(1);
    });

    it('keys an add-stream job by the added file, on the same source', () => {
      const first = stage.add();
      const again = stage.add();
      const otherFile = stage.add({
        path: '/media/other.srt',
        name: 'other.srt',
      });

      expect(again).toBe(first);
      expect(otherFile).not.toBe(first);
      expect(manager.list()).toHaveLength(2);
    });

    it('stages a different stream, or the same stream of another source, separately', () => {
      stage.remove();
      stage.remove(ENG_SUBTITLE);
      stage.remove(JPN_AUDIO, OTHER_SOURCE);

      expect(manager.list()).toHaveLength(3);
    });

    it('still deduplicates while the staged job is queued or running', () => {
      const remove = stage.remove();
      manager.run(remove.runId);

      const again = stage.remove();

      expect(again.id).toBe(remove.id);
      expect(manager.list()).toHaveLength(1);
    });

    it('never deduplicates extract jobs', () => {
      stage.extract();
      stage.extract();
      expect(manager.list()).toHaveLength(2);
    });
  });

  describe('planning', () => {
    it('groups every pending job of a source into one planned run with its command preview', () => {
      const remove = stage.remove();
      const add = stage.add();
      const extract = stage.extract();
      const other = stage.remove(JPN_AUDIO, OTHER_SOURCE);

      expect(manager.runs()).toHaveLength(2);
      const [sample, otherRun] = manager.runs();
      expect(sample).toMatchObject({
        status: 'planned',
        source: SOURCE,
        jobIds: [remove.id, add.id, extract.id],
      });
      expect(sample?.command).toBe(
        [
          'ffmpeg -n',
          '  -i /media/sample.mkv',
          '  -i /media/sample.forced.eng.srt',
          '  -map 0 -map -0:d -map -0:1 -map 1:0',
          '  -c copy -disposition:5 +forced -metadata:s:5 language=eng',
          '  -max_interleave_delta 0',
          '  /media/sample.edited.mkv',
          '  -map 0:4',
          '  -c:s srt',
          '  /media/sample.eng.srt',
        ].join(' \\\n')
      );
      expect(otherRun).toMatchObject({
        jobIds: [other.id],
        source: OTHER_SOURCE,
      });
    });

    it('keeps a planned run id as jobs join and leave, and drops it with its last job', () => {
      const runChanged = vi.fn();
      const runRemoved = vi.fn();
      manager.on('runChanged', runChanged);
      manager.on('runRemoved', runRemoved);
      const first = stage.extract();
      const runId = first.runId;
      const second = stage.extract(JPN_AUDIO);
      expect(second.runId).toBe(runId);
      expect(manager.runs()).toHaveLength(1);

      manager.discard(first.id);
      expect(manager.runs()[0]).toMatchObject({
        id: runId,
        jobIds: [second.id],
      });
      expect(runRemoved).not.toHaveBeenCalled();

      manager.discard(second.id);
      expect(manager.runs()).toEqual([]);
      expect(runRemoved).toHaveBeenCalledExactlyOnceWith(runId);
    });

    it('leaves a run without a command when it cannot be planned', () => {
      stage.extract({ index: 5, type: 'subtitle', codec: 'hdmv_pgs_subtitle' });
      expect(manager.runs()[0]?.command).toBeUndefined();
    });
  });

  describe('run', () => {
    it('admits a planned run when nothing runs, and queues the next one', () => {
      const first = stage.extract();
      const second = stage.extract(JPN_AUDIO, OTHER_SOURCE);

      manager.run(first.runId);
      manager.run(second.runId);

      expect(runStatuses(manager)).toEqual(['running', 'queued']);
      expect(jobStatuses(manager)).toEqual(['running', 'queued']);
    });

    it('ignores runs that are not planned or failed, and unknown ids', () => {
      const job = stage.extract();
      manager.run(job.runId);
      const changed = vi.fn();
      manager.on('changed', changed);
      manager.on('runChanged', changed);

      manager.run(job.runId);
      manager.run('nope');

      expect(changed).not.toHaveBeenCalled();
      expect(runStatuses(manager)).toEqual(['running']);
    });

    it('runs every job of the planned run as ONE run — the extracts with the structural ones', () => {
      const remove = stage.remove();
      const add = stage.add();
      const extract = stage.extract();
      const other = stage.remove(JPN_AUDIO, OTHER_SOURCE);

      manager.run(remove.runId);

      const byId = new Map(manager.list().map((job) => [job.id, job]));
      for (const id of [remove.id, add.id, extract.id]) {
        expect(byId.get(id)?.status).toBe('running');
        expect(byId.get(id)?.runId).toBe(remove.runId);
      }
      expect(byId.get(other.id)?.status).toBe('pending');
    });

    it('re-plans a failed run on retry, merging whatever waits on the source', async () => {
      const remove = stage.remove();
      manager.run(remove.runId);
      const run = await executor.started(1);
      run.resolve({
        ok: false,
        error: { kind: 'exit', exitCode: 1, excerpt: 'boom' },
      });
      await vi.waitFor(() => expect(runStatuses(manager)).toEqual(['failed']));
      const failedRunId = remove.runId;
      const add = stage.add();
      expect(add.runId).not.toBe(failedRunId);

      manager.run(failedRunId);

      await executor.started(2);
      expect(manager.runs()).toHaveLength(1);
      const [merged] = manager.runs();
      expect(merged).toMatchObject({
        status: 'running',
        jobIds: [remove.id, add.id],
      });
      expect(merged?.error).toBeUndefined();
      expect(manager.list().every((job) => job.status === 'running')).toBe(
        true
      );
    });
  });

  describe('runOnly', () => {
    it('splits the job (and the jobs sharing its output) into its own run and starts it, the rest staying planned', async () => {
      const remove = stage.remove();
      const add = stage.add();
      const extract = stage.extract();
      const plannedId = extract.runId;

      manager.runOnly(extract.id);

      const started = await executor.started(1);
      expect(started.plan.outputs).toEqual([
        {
          kind: 'extract',
          path: '/media/sample.eng.srt',
          streamIndex: 4,
          codec: 'srt',
        },
      ]);
      const extractRun = manager
        .runs()
        .find((run) => run.jobIds.includes(extract.id));
      expect(extractRun).toMatchObject({
        status: 'running',
        jobIds: [extract.id],
      });
      expect(extractRun?.id).not.toBe(plannedId);
      expect(manager.runs().find((run) => run.id === plannedId)).toMatchObject({
        status: 'planned',
        jobIds: [remove.id, add.id],
        command: expect.not.stringContaining('-map 0:4'),
      });
    });

    it('takes the structural siblings along — they share the edited copy', () => {
      const remove = stage.remove();
      const add = stage.add();
      stage.extract();

      manager.runOnly(remove.id);

      expect(manager.list().find((job) => job.id === add.id)?.status).toBe(
        'running'
      );
      expect(manager.list().find((job) => job.id === add.id)?.runId).toBe(
        manager.list().find((job) => job.id === remove.id)?.runId
      );
      expect(runStatuses(manager)).toEqual(['planned', 'running']);
    });

    it('is a plain run when the group is the whole run, and a no-op on a non-pending job', () => {
      const extract = stage.extract();
      manager.runOnly(extract.id);
      expect(runStatuses(manager)).toEqual(['running']);
      expect(manager.list()[0]?.runId).toBe(extract.runId);

      const changed = vi.fn();
      manager.on('runChanged', changed);
      manager.runOnly(extract.id);
      manager.runOnly('nope');
      expect(changed).not.toHaveBeenCalled();
    });
  });

  describe('runAll', () => {
    it('admits every planned run oldest first: one running, the rest queued', () => {
      stage.extract();
      stage.remove();
      stage.add(EXTERNAL_SUBTITLE, OTHER_SOURCE);

      manager.runAll();

      expect(runStatuses(manager)).toEqual(['running', 'queued']);
      expect(jobStatuses(manager)).toEqual(['running', 'running', 'queued']);
    });
  });

  it('freezes saved subtitle edits while queued and accepts edits after cancellation', () => {
    const blocker = stage.extract(ENG_SUBTITLE, OTHER_SOURCE);
    const subtitle = stage.add();
    const saved = [{ start: 500, end: 1000, text: 'Saved cue' }];
    const updated = [{ start: 600, end: 1100, text: 'Later edit' }];

    manager.run(blocker.runId);
    manager.updateSubtitleCues(subtitle.id, saved);
    manager.runOnly(subtitle.id);
    const queued = manager.list().find(({ id }) => id === subtitle.id);
    expect(queued?.status).toBe('queued');
    expect(() => manager.updateSubtitleCues(subtitle.id, updated)).toThrow();
    expect(manager.list()).toContainEqual(
      expect.objectContaining({
        id: subtitle.id,
        input: expect.objectContaining({ editedCues: saved }),
      })
    );

    manager.cancel(queued!.runId);
    manager.updateSubtitleCues(subtitle.id, updated);
    expect(manager.list()).toContainEqual(
      expect.objectContaining({
        id: subtitle.id,
        status: 'pending',
        input: expect.objectContaining({ editedCues: updated }),
      })
    );
  });

  describe('cancel', () => {
    it('returns the whole run to planned and promotes the oldest queued run', () => {
      const remove = stage.remove();
      stage.add();
      const other = stage.extract(ENG_SUBTITLE, OTHER_SOURCE);
      manager.run(remove.runId);
      manager.run(other.runId);
      expect(runStatuses(manager)).toEqual(['running', 'queued']);

      manager.cancel(remove.runId);

      expect(runStatuses(manager)).toEqual(['planned', 'running']);
      expect(jobStatuses(manager)).toEqual(['pending', 'pending', 'running']);
      expect(manager.runs()[0]?.id).toBe(remove.runId);
    });

    it('ignores planned, finished and unknown runs', () => {
      const pending = stage.extract();
      const changed = vi.fn();
      manager.on('runChanged', changed);

      manager.cancel(pending.runId);
      manager.cancel('nope');

      expect(changed).not.toHaveBeenCalled();
    });

    it('promotes queued runs in the order they were queued, not creation order', () => {
      const blocker = stage.extract(JPN_AUDIO);
      const a = stage.extract({ ...JPN_AUDIO, index: 2 }, OTHER_SOURCE);
      const b = stage.extract(
        { ...JPN_AUDIO, index: 3 },
        { path: '/media/third.mkv', name: 'third.mkv' }
      );
      manager.run(blocker.runId);
      // `b` is queued BEFORE `a`, even though `a` was created first.
      manager.run(b.runId);
      manager.run(a.runId);
      expect(runStatuses(manager)).toEqual(['running', 'queued', 'queued']);

      manager.cancel(blocker.runId);

      expect(manager.runs().find((run) => run.id === b.runId)?.status).toBe(
        'running'
      );
      expect(manager.runs().find((run) => run.id === a.runId)?.status).toBe(
        'queued'
      );
    });
  });

  describe('discard', () => {
    it('removes the job and emits its id', () => {
      const job = stage.extract();
      const removed = vi.fn();
      manager.on('removed', removed);

      manager.discard(job.id);

      expect(manager.list()).toEqual([]);
      expect(removed).toHaveBeenCalledExactlyOnceWith(job.id);
    });

    it('cancels a running job’s run first, so its siblings return to pending', () => {
      const remove = stage.remove();
      const add = stage.add();
      const other = stage.extract(ENG_SUBTITLE, OTHER_SOURCE);
      manager.run(remove.runId);
      manager.run(other.runId);

      manager.discard(remove.id);

      expect(manager.list().map((job) => job.id)).toEqual([add.id, other.id]);
      expect(jobStatuses(manager)).toEqual(['pending', 'running']);
    });

    it('ignores an unknown id', () => {
      const removed = vi.fn();
      manager.on('removed', removed);
      manager.discard('nope');
      expect(removed).not.toHaveBeenCalled();
    });
  });

  describe('dismiss and dismissDone', () => {
    /** Runs `job`'s run to the given end. */
    async function finish(job: Job, ok: boolean): Promise<void> {
      manager.run(job.runId);
      const run = await executor.started(executor.runs.length + 1);
      run.resolve(
        ok
          ? done(job.input.outputPath)
          : { ok: false, error: { kind: 'exit', exitCode: 1, excerpt: 'boom' } }
      );
      await vi.waitFor(() =>
        expect(
          manager.runs().find((entry) => entry.id === job.runId)?.status
        ).toBe(ok ? 'done' : 'failed')
      );
    }

    it('removes a finished run with its jobs, and only done runs on dismissDone', async () => {
      const doneJob = stage.extract();
      await finish(doneJob, true);
      const failedJob = stage.extract(JPN_AUDIO, OTHER_SOURCE);
      await finish(failedJob, false);
      const pending = stage.remove();
      const removedJobs = vi.fn();
      const removedRuns = vi.fn();
      manager.on('removed', removedJobs);
      manager.on('runRemoved', removedRuns);

      manager.dismiss(pending.runId);
      expect(removedRuns).not.toHaveBeenCalled();

      manager.dismissDone();

      expect(manager.list().map((job) => job.id)).toEqual([
        failedJob.id,
        pending.id,
      ]);
      expect(runStatuses(manager)).toEqual(['failed', 'planned']);
      expect(removedJobs).toHaveBeenCalledExactlyOnceWith(doneJob.id);
      expect(removedRuns).toHaveBeenCalledExactlyOnceWith(doneJob.runId);

      manager.dismiss(failedJob.runId);
      expect(manager.list().map((job) => job.id)).toEqual([pending.id]);
    });
  });

  describe('initialJobs', () => {
    it('restores queued/running jobs as pending and re-plans them; finished ones keep their runs', () => {
      const base: Job = {
        id: 'a',
        type: 'extract-stream',
        status: 'running',
        runId: 'old-run',
        input: {
          source: SOURCE,
          stream: ENG_SUBTITLE,
          outputPath: '/media/sample.eng.srt',
        },
      };
      manager = create(executor, {
        initialJobs: [
          base,
          { ...base, id: 'b', status: 'queued', runId: 'old-run' },
          {
            ...base,
            id: 'c',
            status: 'done',
            runId: 'finished-run',
            result: { outputPath: '/media/sample.eng.srt' },
          },
        ],
      });

      expect(
        manager.list().map((job) => [job.id, job.status, job.runId])
      ).toEqual([
        ['a', 'pending', 'id-1'],
        ['b', 'pending', 'id-1'],
        ['c', 'done', 'finished-run'],
      ]);
      expect(manager.runs()).toEqual([
        { id: 'finished-run', status: 'done', source: SOURCE, jobIds: ['c'] },
        expect.objectContaining({
          id: 'id-1',
          status: 'planned',
          jobIds: ['a', 'b'],
        }),
      ]);
    });
  });

  describe('execution', () => {
    it('resolves the binary, sets the command, keeps progress and log on the run, and finishes done', async () => {
      const job = stage.extract();

      manager.run(job.runId);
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
      expect(manager.runs()[0]?.command).toBe(
        [
          'ffmpeg -n',
          '  -i /media/sample.mkv',
          '  -map 0:4',
          '  -c:s srt',
          '  /media/sample.eng.srt',
        ].join(' \\\n')
      );

      run.options.onProgress?.({ percent: 40, outTime: 2400 });
      run.options.onLog?.('Input #0, matroska,webm');
      run.options.onLog?.('Stream mapping:');
      run.resolve(done('/media/sample.eng.srt', 4321));
      await vi.waitFor(() => expect(runStatuses(manager)).toEqual(['done']));

      expect(manager.runs()[0]).toMatchObject({
        status: 'done',
        progress: { percent: 40, outTime: 2400 },
        log: 'Input #0, matroska,webm\nStream mapping:',
      });
      expect(manager.runs()[0]?.elapsed).toBeGreaterThanOrEqual(0);
      expect(manager.list()[0]).toMatchObject({
        status: 'done',
        result: { outputPath: '/media/sample.eng.srt', size: 4321 },
      });
    });

    it('coalesces progress and log into one run patch per interval, the latest progress winning', async () => {
      vi.useFakeTimers();
      try {
        const job = stage.extract();
        manager.run(job.runId);
        // The fake timers also hold the microtasks the start goes through.
        await vi.advanceTimersByTimeAsync(0);
        const run = executor.runs[0];
        expect(run).toBeDefined();
        const changed = vi.fn();
        manager.on('runChanged', changed);

        run?.options.onProgress?.({ percent: 10 });
        run?.options.onProgress?.({ percent: 20 });
        run?.options.onLog?.('one');
        run?.options.onLog?.('two');
        expect(changed).not.toHaveBeenCalled();

        await vi.advanceTimersByTimeAsync(RUN_UPDATE_INTERVAL);

        expect(changed).toHaveBeenCalledTimes(1);
        expect(manager.runs()[0]).toMatchObject({
          status: 'running',
          progress: { percent: 20 },
          log: 'one\ntwo',
        });
      } finally {
        vi.useRealTimers();
      }
    });

    it('keeps a bounded log tail', async () => {
      const job = stage.extract();
      manager.run(job.runId);
      const run = await executor.started(1);
      for (let line = 0; line < LOG_TAIL_LINES + 5; line++) {
        run.options.onLog?.(`line ${line}`);
      }
      run.resolve(done('/media/sample.eng.srt'));
      await vi.waitFor(() => expect(runStatuses(manager)).toEqual(['done']));

      const lines = manager.runs()[0]?.log?.split('\n') ?? [];
      expect(lines).toHaveLength(LOG_TAIL_LINES);
      expect(lines[0]).toBe('line 5');
    });

    it('fails a run with binary-missing when no ffmpeg resolves, without executing', async () => {
      manager = create(executor, { binaries: async () => undefined });
      const job = stage.extract();

      manager.run(job.runId);
      await vi.waitFor(() => expect(runStatuses(manager)).toEqual(['failed']));

      expect(manager.runs()[0]?.error).toEqual({
        kind: 'binary-missing',
        excerpt: NO_FFMPEG_EXCERPT,
      });
      expect(jobStatuses(manager)).toEqual(['failed']);
      expect(executor.runs).toHaveLength(0);
    });

    it('fails a run whose plan cannot be built (a bitmap subtitle extract)', async () => {
      const job = stage.extract({
        index: 5,
        type: 'subtitle',
        codec: 'hdmv_pgs_subtitle',
      });

      manager.run(job.runId);
      await vi.waitFor(() => expect(runStatuses(manager)).toEqual(['failed']));

      expect(manager.runs()[0]?.error).toMatchObject({
        kind: 'exit',
        excerpt: expect.stringContaining("can't be extracted yet"),
      });
      expect(executor.runs).toHaveLength(0);
    });

    it('fails the run with the operation error, keeping the log for the card', async () => {
      const job = stage.extract();
      manager.run(job.runId);
      const run = await executor.started(1);
      run.options.onLog?.('sample.eng.srt: Permission denied');
      run.resolve({
        ok: false,
        error: { kind: 'exit', exitCode: 1, excerpt: 'Permission denied' },
      });
      await vi.waitFor(() => expect(runStatuses(manager)).toEqual(['failed']));

      expect(manager.runs()[0]).toMatchObject({
        error: { kind: 'exit', exitCode: 1, excerpt: 'Permission denied' },
        log: 'sample.eng.srt: Permission denied',
        command: expect.stringContaining('ffmpeg'),
      });
    });

    it('gives every job of a structural run its result', async () => {
      const remove = stage.remove();
      const add = stage.add();

      manager.run(remove.runId);
      const run = await executor.started(1);

      expect(run.plan.outputs).toEqual([
        {
          kind: 'edited',
          path: '/media/sample.edited.mkv',
          removedStreams: [1],
          addedStreams: [
            {
              input: 0,
              streamIndex: 0,
              language: 'eng',
              flagChanges: { forced: true },
            },
          ],
        },
      ]);
      run.resolve(done('/media/sample.edited.mkv', 999));
      await vi.waitFor(() =>
        expect(jobStatuses(manager)).toEqual(['done', 'done'])
      );
      for (const job of manager.list()) {
        expect(job.result).toEqual({
          outputPath: '/media/sample.edited.mkv',
          size: 999,
        });
        expect(job.runId).toBe(add.runId);
      }
    });

    it('promotes the next queued run when one finishes', async () => {
      const first = stage.extract();
      const second = stage.extract(JPN_AUDIO, OTHER_SOURCE);
      manager.run(first.runId);
      manager.run(second.runId);
      const run = await executor.started(1);
      expect(executor.runs).toHaveLength(1);

      run.resolve(done('/media/sample.eng.srt'));
      const next = await executor.started(2);

      expect(runStatuses(manager)).toEqual(['done', 'running']);
      expect(next.plan.outputs[0]).toMatchObject({
        path: '/media/other.audio1.mka',
      });
    });

    it('cancel aborts the process; the late settle changes nothing, and a re-run is a new attempt under the same run id', async () => {
      const job = stage.extract();
      manager.run(job.runId);
      const run = await executor.started(1);
      expect(run.options.signal?.aborted).toBe(false);

      manager.cancel(job.runId);

      expect(run.options.signal?.aborted).toBe(true);
      expect(manager.runs()[0]).toMatchObject({
        id: job.runId,
        status: 'planned',
      });
      expect(manager.runs()[0]?.command).toBeDefined();
      run.options.onProgress?.({ percent: 99 });
      run.reject(new FfmpegError('cancelled', 'cancelled'));
      await vi.waitFor(() => expect(manager.hasActiveRuns()).toBe(false));
      expect(manager.runs()[0]).toMatchObject({ status: 'planned' });
      expect(manager.runs()[0]?.progress).toBeUndefined();

      manager.run(job.runId);
      const rerun = await executor.started(2);
      expect(manager.runs()[0]).toMatchObject({
        id: job.runId,
        status: 'running',
      });
      expect(rerun.options.signal?.aborted).toBe(false);
      // The superseded attempt's settle, arriving now, is ignored.
      run.resolve(done('/media/sample.eng.srt'));
      await Promise.resolve();
      expect(manager.runs()[0]?.status).toBe('running');
    });

    it('turns a crash of the operation into a failed run', async () => {
      const job = stage.extract();
      manager.run(job.runId);
      const run = await executor.started(1);

      run.reject(new Error('an output must never be an input of its run'));
      await vi.waitFor(() => expect(runStatuses(manager)).toEqual(['failed']));

      expect(manager.runs()[0]?.error).toEqual({
        kind: 'exit',
        excerpt: 'an output must never be an input of its run',
      });
    });

    it('drains: aborts every executing run and resolves once they settled', async () => {
      const job = stage.extract();
      manager.run(job.runId);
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
      stage.extract();
      stop();
      stage.extract(JPN_AUDIO);
      expect(changed).toHaveBeenCalledTimes(1);
    });
  });
});

/** A typed `Run` sample, so an unused-import lint can't complain about the type. */
export type ManagerRun = Run;
