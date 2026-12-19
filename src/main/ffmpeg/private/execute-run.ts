import {
  mkdir,
  mkdtemp,
  open,
  rm,
  rmdir,
  stat,
  unlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';

import { log } from '@main/logs';
import type { BinaryPaths } from '@shared/api';
import { TEMP_FOLDER_NAME } from '@shared/constants';
import type { JobOutput, RunError, RunProgress } from '@shared/jobs';
import type { Milliseconds } from '@shared/types';

import { buildRunArgs } from './build-run-args';
import { isFfmpegError } from './ffmpeg-error';
import type { FfmpegError } from './ffmpeg-error';
import { createProgressParser } from './parse-progress';
import type { ProgressBlock } from './parse-progress';
import type { RunPlan } from './run-plan';
import { spawnBinary, STDERR_TAIL_LINES } from './spawn-binary';

/** Options of {@link executeRun}. */
export type ExecuteRunOptions = {
  /**
   * Aborting stops ffmpeg (its graceful `q`, then a kill after
   * {@link CANCEL_GRACE_TIMEOUT}), deletes what the run wrote, and rethrows
   * the runner's `cancelled` error.
   */
  signal?: AbortSignal;
  /** Called with every progress block ffmpeg reports, mapped onto the run progress shape. */
  onProgress?: (progress: RunProgress) => void;
  /** Called with every line ffmpeg writes to stderr — its log; progress never appears here. */
  onLog?: (line: string) => void;
};

/** What a successful run produced. */
export type RunOutcome = {
  /** The plan's outputs, in plan order, each with its size on disk. */
  outputs: readonly JobOutput[];
};

/** Result of {@link executeRun}. */
export type ExecuteRunResult =
  | {
      /** Discriminant. */
      ok: true;
      /** The produced files. */
      value: RunOutcome;
    }
  | {
      /** Discriminant. */
      ok: false;
      /** Why the run failed — the run error shape, ONE for every run (roadmap 5.7). */
      error: RunError;
    };

/**
 * The arguments that make a run observable, prepended to the plan's
 * essential ones and kept OUT of the displayed command: no version banner,
 * no `-stats` redraw line on stderr (the log stays about the run, and its
 * length independent of the media's), the progress stream on stdout.
 */
export const RUN_PLUMBING_ARGS: readonly string[] = [
  '-hide_banner',
  '-nostats',
  '-loglevel',
  'info',
  '-progress',
  'pipe:1',
];

/**
 * How long a cancelled run gets to honor the graceful `q` before the child
 * is killed: ffmpeg flushes and writes the trailers in well under a second.
 */
export const CANCEL_GRACE_TIMEOUT: Milliseconds = 3_000;

/** What an output looked like before the run, to tell what the run touched. */
type OutputSnapshot = {
  /** The output's path. */
  path: string;
  /** Whether a file was there. */
  existed: boolean;
  /** Its size, when it was. */
  size: number;
  /** Its modification time, when it was. */
  mtimeMs: number;
};

/** Stats an output, as data — a missing file is a normal answer. */
async function snapshotOutput(path: string): Promise<OutputSnapshot> {
  try {
    const stats = await stat(path);
    return { path, existed: true, size: stats.size, mtimeMs: stats.mtimeMs };
  } catch {
    return { path, existed: false, size: 0, mtimeMs: 0 };
  }
}

/**
 * Deletes what a failed or cancelled run wrote — never junk next to the
 * source (roadmap 5.8): a file that wasn't there before, or one the run
 * rewrote (a `-y` truncation shows as a changed size or mtime). An output
 * the run never opened — refused under `-n`, or a failure before opening it
 * — is unchanged and stays: it is the user's file.
 */
async function removeTouchedOutputs(
  before: readonly OutputSnapshot[]
): Promise<void> {
  await Promise.all(
    before.map(async (snapshot) => {
      const after = await snapshotOutput(snapshot.path);
      if (!after.existed) return;
      const untouched =
        snapshot.existed &&
        after.size === snapshot.size &&
        after.mtimeMs === snapshot.mtimeMs;
      if (untouched) return;
      try {
        await unlink(snapshot.path);
        log.info(`Deleted the partial output ${snapshot.path}`);
      } catch (error) {
        // The run's junk stays next to the source: the user has to know.
        log.warn(
          `Could not delete the partial output ${snapshot.path}:`,
          error
        );
      }
    })
  );
}

/**
 * Maps a progress block onto the run progress shape: percent = out time
 * over the source duration (the final block is 100 whatever ffmpeg's last
 * out time — a subtitle track ends before the media does), or no percent
 * at all when the duration is unknown (an indeterminate bar).
 */
function toRunProgress(
  block: ProgressBlock,
  duration: Milliseconds | undefined
): RunProgress {
  const progress: RunProgress = {};
  if (block.outTime !== undefined) {
    progress.outTime = block.outTime;
  }
  if (block.speed !== undefined) {
    progress.speed = block.speed;
  }
  if (duration !== undefined && duration > 0) {
    progress.percent = block.end
      ? 100
      : Math.min(
          100,
          Math.round(((block.outTime ?? 0) / duration) * 1000) / 10
        );
  }
  return progress;
}

/**
 * Maps a runner failure onto the run error kinds. `cancelled` is rethrown
 * before reaching here; `timeout` can't happen (a run has no time budget)
 * and is typed for exhaustiveness.
 */
function classifyRunFailure(error: FfmpegError): RunError {
  switch (error.kind) {
    case 'binary-missing':
      return { kind: 'binary-missing', excerpt: error.message };
    case 'spawn':
      return { kind: 'spawn', excerpt: error.message };
    case 'exit':
      return {
        kind: 'exit',
        ...(error.exitCode === undefined ? {} : { exitCode: error.exitCode }),
        excerpt: error.stderrTail === '' ? error.message : error.stderrTail,
      };
    case 'timeout':
    case 'cancelled':
      return { kind: 'exit', excerpt: error.message };
    default:
      return error.kind satisfies never;
  }
}

/**
 * Runs a {@link RunPlan} — THE operation of this layer (roadmap 5.12): one
 * ffmpeg invocation writing every output of the plan in one pass, its
 * progress parsed off stdout and its stderr streamed as the log. Stateless
 * — the ffmpeg path arrives as a parameter — and expected failures come
 * back as data; only an abort throws, as the runner's `cancelled` error,
 * after the run's partial outputs were deleted.
 *
 * Two guards the exit code doesn't give: an output that already exists is
 * refused HERE when the plan carries no consent — ffmpeg 9 exits 0 after
 * refusing one under `-n`, leaving the other outputs unwritten — and after
 * a zero exit every output must be on disk, or the run failed. An output
 * naming the source or an input throws: that is a plan the compiler must
 * never produce (the `-y` truncation would destroy the file being read).
 *
 * @param binaries - The resolved ffmpeg path.
 * @param plan - The run.
 * @param options - Cancellation, progress and log callbacks.
 * @returns The produced files, or the classified failure.
 * @example
 * ```ts
 * const result = await executeRun({ ffmpeg }, plan, {
 *   signal: controller.signal,
 *   onProgress: (progress) => console.log(progress.percent),
 *   onLog: (line) => log.push(line),
 * });
 * if (result.ok) console.log(result.value.outputs.map((output) => output.size));
 * ```
 */
export async function executeRun(
  binaries: Pick<BinaryPaths, 'ffmpeg'>,
  plan: RunPlan,
  { signal, onProgress, onLog }: ExecuteRunOptions = {}
): Promise<ExecuteRunResult> {
  const inputPaths = [
    plan.source.path,
    ...plan.inputs
      .filter((input) => input.srt === undefined)
      .map((input) => input.path),
  ];
  const clobbered = plan.outputs.find((output) =>
    inputPaths.includes(output.path)
  );
  if (clobbered) {
    throw new Error(
      `${clobbered.path}: an output must never be an input of its run`
    );
  }

  const before = await Promise.all(
    plan.outputs.map((output) => snapshotOutput(output.path))
  );
  if (!plan.overwrite) {
    const existing = before.find((snapshot) => snapshot.existed);
    if (existing) {
      return {
        ok: false,
        error: {
          kind: 'output-exists',
          excerpt: `${existing.path} already exists`,
        },
      };
    }
  }

  const parser = createProgressParser();
  const stderrTail: string[] = [];
  let generatedDir: string | undefined;
  const generatedFiles: string[] = [];
  const openedExports = new Set<string>();
  let startedFfmpeg = false;
  const directExports = plan.outputs.filter(
    (output) => output.kind === 'subtitle-file'
  );
  try {
    const inputs = [...plan.inputs];
    if (inputs.some((input) => input.srt !== undefined || input.snapshot)) {
      const root = join(tmpdir(), TEMP_FOLDER_NAME, 'generated-subtitles');
      await mkdir(root, { recursive: true });
      generatedDir = await mkdtemp(join(root, 'run-'));
      for (const [index, input] of inputs.entries()) {
        const content = input.srt ?? input.snapshot;
        if (content === undefined) continue;
        const extension =
          input.srt === undefined ? extname(input.path) : '.srt';
        const path = join(generatedDir, `${index}${extension}`);
        generatedFiles.push(path);
        await writeFile(path, content, { signal });
        inputs[index] = { ...input, path };
      }
    }
    const args = buildRunArgs({ ...plan, inputs });
    if (args.length > 0) {
      startedFfmpeg = true;
      await spawnBinary(binaries.ffmpeg, [...RUN_PLUMBING_ARGS, ...args], {
        signal,
        gracefulStop: CANCEL_GRACE_TIMEOUT,
        onStdout: (line) => {
          const block = parser.push(line);
          if (!block) return;
          onProgress?.(toRunProgress(block, plan.source.duration));
        },
        onStderr: (line) => {
          stderrTail.push(line);
          if (stderrTail.length > STDERR_TAIL_LINES) {
            stderrTail.shift();
          }
          onLog?.(line);
        },
      });
    }
    for (const output of directExports) {
      signal?.throwIfAborted();
      const file = await open(output.path, plan.overwrite ? 'w' : 'wx');
      openedExports.add(output.path);
      try {
        await file.writeFile(output.srt, { signal });
      } finally {
        await file.close();
      }
    }
  } catch (error) {
    await removeTouchedOutputs(
      before.filter(
        ({ path }) =>
          openedExports.has(path) ||
          (startedFfmpeg &&
            !directExports.some((output) => output.path === path))
      )
    );
    if (!isFfmpegError(error)) throw error;
    if (error.kind === 'cancelled') throw error;
    return { ok: false, error: classifyRunFailure(error) };
  } finally {
    if (generatedDir) {
      try {
        await Promise.all(
          generatedFiles.map((path) => rm(path, { force: true }))
        );
        await rmdir(generatedDir);
      } catch (error) {
        log.warn(
          `Could not clean up generated subtitles in ${generatedDir}:`,
          error
        );
      }
    }
  }

  const outputs: JobOutput[] = [];
  for (const output of plan.outputs) {
    const written = await snapshotOutput(output.path);
    if (!written.existed) {
      await removeTouchedOutputs(before);
      const detail =
        stderrTail.length === 0 ? '' : `: ${stderrTail.join('\n')}`;
      return {
        ok: false,
        error: {
          kind: 'exit',
          exitCode: 0,
          excerpt: `${output.path} was not written${detail}`,
        },
      };
    }
    outputs.push({ outputPath: output.path, size: written.size });
  }
  return { ok: true, value: { outputs } };
}
