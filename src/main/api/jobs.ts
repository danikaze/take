import { readFile } from 'node:fs/promises';
import { isAbsolute } from 'node:path';

import { app, BrowserWindow } from 'electron';
import type { Event } from 'electron';

import { convertSubtitleToUtf8, createJobManager } from '@main/jobs';
import type { JobManager, RunBinaries } from '@main/jobs';
import { log } from '@main/logs';
import { onSettingChange, readSetting } from '@main/settings';
import { isFfmpegReady } from '@shared/api';
import type { AppApi } from '@shared/api';
import {
  isEditableJob,
  isWorkspaceJob,
  isJobSpec,
  isJobType,
  isStructuralJob,
  subtitleSnapshotError,
} from '@shared/jobs';
import type { JobInputs, JobSpecs, JobType } from '@shared/jobs';
import type { SubtitleEncoding } from '@shared/media/subtitle-encodings';
import { addedStreamType } from '@shared/utils/stream-file';

import { emitApiEvent } from './events';
import { getBinaryResolver } from './ffmpeg';

/**
 * The one job manager of the process (see `src/main/jobs`), created on first
 * use — like the settings store — over the binary resolver (it asks for the
 * ffmpeg to spawn right before each run) and forwarding every change to the
 * renderer as `jobs.changed`/`jobs.removed` push events, so the renderer's
 * `state/jobs.ts` can mirror the list (roadmap 5.3). Nothing is seeded any
 * more: the mock jobs of the mock-UI days went with real execution (roadmap
 * 5.12, commit 3) — a run on their demo path would only fail.
 */
let manager: JobManager | undefined;

// Keep bytes out of renderer job events. Discarded jobs remain undoable
// until the workspace closes, while queued runs can outlive that workspace.
const subtitles = new Map<
  string,
  {
    original: Buffer;
    bytes: Buffer;
    encoding: SubtitleEncoding;
    sourceEncoding?: string;
    session?: AbortSignal;
  }
>();

function logSubtitleEncoding(
  name: string,
  result: ReturnType<typeof convertSubtitleToUtf8>
): void {
  log[result.level](`Subtitle encoding for ${name}: ${result.summary}`);
}

export function stagedSubtitleSourceEncoding(id: string): string | undefined {
  return subtitles.get(id)?.sourceEncoding;
}

export function stagedSubtitleBytes(id: string): Buffer {
  const snapshot = subtitles.get(id);
  if (!snapshot) throw new Error('Missing staged subtitle snapshot');
  return snapshot.bytes;
}

let workspace: { path: string; signal: AbortSignal } | undefined;

/** Associate saves with this particular open, including same-path reopens. */
export function setJobWorkspace(path: string, signal: AbortSignal): void {
  workspace = { path, signal };
  signal.addEventListener(
    'abort',
    () => {
      const live = new Set(manager?.list().map((job) => job.id));
      for (const [id, snapshot] of subtitles) {
        if (snapshot.session === signal && !live.has(id)) subtitles.delete(id);
      }
    },
    { once: true }
  );
}

/** Whether a run is executing or queued for execution. */
export function hasActiveRuns(): boolean {
  return manager?.hasActiveRuns() ?? false;
}

/** Whether quitting would discard an unapplied stream or subtitle edit. */
export function hasUnappliedJobs(): boolean {
  return (
    manager
      ?.list()
      .some((job) => isStructuralJob(job) && job.status !== 'done') ?? false
  );
}

/** The active FFmpeg executable for a new run, once both tools are ready. */
async function resolveRunBinaries(): Promise<RunBinaries | undefined> {
  const status = await getBinaryResolver().current();
  const ffmpeg = status.ffmpeg.path;
  return ffmpeg !== undefined && isFfmpegReady(status) ? { ffmpeg } : undefined;
}

/** The manager, created on first use (see {@link manager}). */
function getManager(): JobManager {
  if (manager) return manager;
  const jobs = createJobManager({
    binaries: resolveRunBinaries,
    subtitleBytes: stagedSubtitleBytes,
    workspaceSignal: (path) =>
      workspace?.path === path ? workspace.signal : undefined,
    afterSave: () => readSetting('afterSave'),
    openOutput: (source, path) =>
      emitApiEvent('jobs.openOutput', { source, path }),
    editedOutputFormat: readSetting('editedOutputFormat'),
  });
  manager = jobs;
  onSettingChange('editedOutputFormat', (format) =>
    jobs.setEditedOutputFormat(format)
  );
  manager.on('changed', (job) => {
    if (job.status === 'done') subtitles.delete(job.id);
    const snapshot = subtitles.get(job.id);
    if (snapshot && job.type === 'add-stream') {
      const encoding = job.input.subtitleEncoding ?? 'original';
      if (snapshot.encoding !== encoding) {
        const result = convertSubtitleToUtf8(snapshot.original, encoding);
        snapshot.bytes = result.bytes;
        snapshot.sourceEncoding = result.sourceEncoding;
        logSubtitleEncoding(job.input.file.name, result);
        snapshot.encoding = encoding;
      }
    }
    emitApiEvent('jobs.changed', job);
  });
  manager.on('removed', (id) => {
    const session = subtitles.get(id)?.session;
    if (!session || session.aborted) subtitles.delete(id);
    emitApiEvent('jobs.removed', { id });
  });
  manager.on('runChanged', (run) => emitApiEvent('jobs.runChanged', run));
  manager.on('runRemoved', (id) => emitApiEvent('jobs.runRemoved', { id }));
  return manager;
}

/** IPC arguments are untrusted: a job or run id is a non-empty string. */
function assertId(id: unknown): asserts id is string {
  if (typeof id !== 'string' || id === '') {
    throw new Error(`Invalid id: ${JSON.stringify(id)}`);
  }
}

/** Finds the input of a staged stream addition for a media query. */
export function findStagedAddStream(
  id: unknown
): JobInputs['add-stream'] | undefined {
  assertId(id);
  const job = manager?.list().find((entry) => entry.id === id);
  if (job?.type !== 'add-stream' || !isWorkspaceJob(job)) {
    return undefined;
  }
  return job.input;
}

/**
 * IPC arguments are untrusted: every file a job reads is named by an
 * ABSOLUTE path (the source, and an add-stream job's added file) — what
 * `media.open` demands too, and what a run hands ffmpeg verbatim.
 */
function assertJobPaths<T extends JobType>(type: T, spec: JobSpecs[T]): void {
  const paths = [spec.source.path];
  if (type === 'add-stream') {
    paths.push((spec as JobSpecs['add-stream']).file.path);
  }
  for (const path of paths) {
    if (!isAbsolute(path)) {
      throw new Error(`Invalid job path: ${JSON.stringify(path)}`);
    }
  }
}

/**
 * Quit = cancel, drained (roadmap 5.8): with runs executing, the first
 * `before-quit` is held — the windows hide at once, for responsiveness —
 * while the manager aborts every run and awaits their CANCELLATION
 * (milliseconds: the operation's graceful `q`, then its kill fallback), the
 * partial outputs deleted by the operation; then the quit is issued again
 * behind a flag. Every `before-quit` while the drain runs is held too: the
 * audio proxies hold quit for their own cleanup (`registerAudioProxies`),
 * and whichever finishes first re-issues the quit under the other.
 *
 * @returns The job drain handler to call after quit is confirmed.
 */
export function createJobsQuitDrain(): (event: Event) => void {
  let draining = false;
  let drained = false;
  return (event) => {
    const active = manager;
    if (drained) return;
    if (draining) {
      event.preventDefault();
      return;
    }
    if (!active?.hasActiveRuns()) return;
    event.preventDefault();
    draining = true;
    log.info('Quitting with runs executing: cancelling them first');
    for (const window of BrowserWindow.getAllWindows()) {
      window.hide();
    }
    void active.drain().finally(() => {
      drained = true;
      app.quit();
    });
  };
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

  async runs() {
    return getManager().runs();
  },

  async create(type, spec) {
    if (!isJobType(type)) throw new Error('Invalid job type');
    if (!isJobSpec(type, spec)) {
      const input = spec as Record<string, unknown> | null;
      const reason =
        input?.cues !== undefined
          ? subtitleSnapshotError(input.cues)
          : input?.editedCues !== undefined
            ? subtitleSnapshotError(input.editedCues, true)
            : undefined;
      throw new Error(
        'Invalid job: ' +
          type +
          ' (' +
          (reason ?? 'invalid job parameters') +
          ')'
      );
    }
    assertJobPaths(type, spec);
    const jobs = getManager();
    if (type === 'add-stream') {
      const { file, cues, replacesStream } = spec as JobSpecs['add-stream'];
      if (
        !cues &&
        replacesStream === undefined &&
        addedStreamType(file.path) === 'subtitle'
      ) {
        const session = workspace?.signal;
        const convert = readSetting('convertAddedSubtitlesToUtf8');
        const original = await readFile(file.path, { signal: session });
        const encoding = convert ? 'auto' : 'original';
        const result = convertSubtitleToUtf8(original, encoding);
        const job = jobs.create(type, { ...spec, subtitleEncoding: encoding });
        if (!subtitles.has(job.id)) {
          subtitles.set(job.id, {
            original,
            bytes: result.bytes,
            sourceEncoding: result.sourceEncoding,
            encoding,
            session,
          });
          logSubtitleEncoding(file.name, result);
        }
        return job;
      }
    }
    return jobs.create(type, spec);
  },

  async updateSubtitleCues(jobId, cues) {
    assertId(jobId);
    if (cues !== undefined) {
      const reason = subtitleSnapshotError(cues, true);
      if (reason) throw new Error('Invalid edited subtitle cues: ' + reason);
    }
    getManager().updateSubtitleCues(jobId, cues);
  },

  async run(runId) {
    assertId(runId);
    getManager().run(runId);
  },

  async runOnly(jobId) {
    assertId(jobId);
    getManager().runOnly(jobId);
  },

  async runAll() {
    getManager().runAll();
  },

  async cancel(runId) {
    assertId(runId);
    getManager().cancel(runId);
  },

  async discard(jobId) {
    assertId(jobId);
    getManager().discard(jobId);
  },

  async discardPlanned(runId) {
    if (runId !== undefined) assertId(runId);
    getManager().discardPlanned(runId);
  },

  async restorePending(changes) {
    if (!Array.isArray(changes)) throw new Error('Invalid pending job changes');
    const ids = new Set<string>();
    for (const change of changes) {
      if (!change || (!change.before && !change.after))
        throw new Error('Invalid pending job change');
      assertId(change.id);
      if (ids.has(change.id)) throw new Error('Duplicate pending job change');
      ids.add(change.id);
      for (const job of [change.before, change.after]) {
        if (job === undefined) continue;
        if (
          !job ||
          job.id !== change.id ||
          !isEditableJob(job) ||
          !isJobType(job.type) ||
          !isJobSpec(job.type, job.input) ||
          typeof job.input.outputPath !== 'string' ||
          !isAbsolute(job.input.outputPath)
        )
          throw new Error('Invalid pending job revision');
        assertJobPaths(job.type, job.input);
      }
    }
    const jobs = getManager();
    if (!jobs.restorePending(changes)) return false;
    emitApiEvent(
      'jobs.order',
      jobs.list().map(({ id }) => id)
    );
    return true;
  },

  async dismiss(runId) {
    assertId(runId);
    getManager().dismiss(runId);
  },

  async dismissDone() {
    getManager().dismissDone();
  },
};
