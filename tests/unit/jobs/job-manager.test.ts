import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createJobManager } from '@main/jobs';
import type { JobManager } from '@main/jobs';
import type { Job } from '@shared/jobs';
import type { FileDescriptor, StreamDescriptor } from '@shared/media';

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

describe('createJobManager', () => {
  let manager: JobManager;

  beforeEach(() => {
    manager = createJobManager({ newId: sequentialIds() });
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
      manager = createJobManager({
        initialJobs: [done, { ...done, id: 'failed', status: 'failed' }],
        newId: sequentialIds(),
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
      manager = createJobManager({
        initialJobs: [failed],
        newId: sequentialIds(),
      });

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
      manager = createJobManager({
        initialJobs: [failed],
        newId: sequentialIds(),
      });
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
      manager = createJobManager({
        initialJobs: [done, failed],
        newId: sequentialIds(),
      });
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
      manager = createJobManager({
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
