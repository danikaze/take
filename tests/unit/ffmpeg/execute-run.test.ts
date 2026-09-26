import { mkdtemp, readFile, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { beforeAll, describe, expect, it } from 'vitest';

import {
  buildRunArgs,
  executeRun,
  FfmpegError,
  RUN_PLUMBING_ARGS,
} from '@main/ffmpeg';
import type { RunPlan } from '@main/ffmpeg';
import type { JobProgress } from '@shared/jobs';

import {
  createBinaryDirectory,
  createFakeFfmpeg,
  createFakeScript,
} from '../helpers/fake-binary';

const PROGRESS_FIXTURE = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  'fixtures',
  'progress',
  'sample-multitrack.mkv.progress'
);

/** Whether a file exists. */
const exists = (filePath: string): Promise<boolean> =>
  stat(filePath).then(
    () => true,
    () => false
  );

/** An extract plan of the multitrack asset's English subtitles into `directory`. */
function extractPlan(directory: string, overwrite = false): RunPlan {
  return {
    source: { path: '/media/sample.mkv', duration: 6023, streamCount: 7 },
    inputs: [],
    outputs: [
      {
        kind: 'extract',
        path: path.join(directory, 'sample.eng.srt'),
        streamIndex: 3,
        codec: 'srt',
      },
    ],
    overwrite,
  };
}

describe('executeRun', () => {
  it('reports a missing ffmpeg as binary-missing', async () => {
    const result = await executeRun(
      { ffmpeg: '/nonexistent/dir/ffmpeg' },
      extractPlan('/nonexistent/outputs')
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.kind).toBe('binary-missing');
  });

  it('rethrows a cancellation', async () => {
    await expect(
      executeRun(
        { ffmpeg: process.execPath },
        extractPlan('/nonexistent/outputs'),
        {
          signal: AbortSignal.abort(),
        }
      )
    ).rejects.toBeInstanceOf(FfmpegError);
  });

  it('throws on an output that is an input of the run', async () => {
    const plan: RunPlan = {
      ...extractPlan('/media'),
      outputs: [
        {
          kind: 'extract',
          path: '/media/sample.mkv',
          streamIndex: 3,
          codec: 'srt',
        },
      ],
      overwrite: true,
    };
    await expect(
      executeRun({ ffmpeg: process.execPath }, plan)
    ).rejects.toThrow('must never be an input');
  });

  describe.skipIf(process.platform === 'win32')('against fake binaries', () => {
    let binaries: string;
    let outputs: string;

    beforeAll(async () => {
      binaries = await createBinaryDirectory();
      outputs = await mkdtemp(path.join(tmpdir(), 'take-run-outputs-'));
    });

    /** A fresh output directory per test, so the fakes' writes never collide. */
    const freshOutputs = (): Promise<string> =>
      mkdtemp(path.join(outputs, 'run-'));

    it('spawns the plumbing before the plan args, streams progress and log, and reports the outputs', async () => {
      const directory = await freshOutputs();
      const plan = extractPlan(directory);
      const ffmpeg = await createFakeFfmpeg(binaries, 'ffmpeg-done', {
        echoArgs: true,
        progressFile: PROGRESS_FIXTURE,
        stderr: ['Input #0, matroska,webm', 'Stream mapping:'],
        outputDirectory: directory,
        content: '1\n00:00:00,500 --> 00:00:02,000\nWhere are we?\n',
      });
      const progress: JobProgress[] = [];
      const log: string[] = [];

      const result = await executeRun({ ffmpeg }, plan, {
        onProgress: (update) => progress.push(update),
        onLog: (line) => log.push(line),
      });

      expect(result).toEqual({
        ok: true,
        value: { outputs: [{ outputPath: plan.outputs[0]?.path, size: 46 }] },
      });
      const args = [...RUN_PLUMBING_ARGS, ...buildRunArgs(plan)];
      expect(log.slice(0, args.length)).toEqual(args);
      expect(log.slice(args.length)).toEqual([
        'Input #0, matroska,webm',
        'Stream mapping:',
      ]);
      expect(progress).toHaveLength(7);
      // 2508 ms of 6023 → 41.6 %; the final block is 100 whatever its out time.
      expect(progress[0]).toEqual({
        percent: 41.6,
        outTime: 2508,
        speed: 5.02,
      });
      expect(progress.at(-1)).toEqual({
        percent: 100,
        outTime: 6000,
        speed: 1.71,
      });
    });

    it('reports no percentage when the source duration is unknown', async () => {
      const directory = await freshOutputs();
      const plan: RunPlan = {
        ...extractPlan(directory),
        source: { path: '/media/sample.mkv' },
      };
      const ffmpeg = await createFakeFfmpeg(binaries, 'ffmpeg-no-duration', {
        progressFile: PROGRESS_FIXTURE,
        outputDirectory: directory,
      });
      const progress: JobProgress[] = [];
      await executeRun({ ffmpeg }, plan, {
        onProgress: (update) => progress.push(update),
      });
      expect(progress[0]).toEqual({ outTime: 2508, speed: 5.02 });
      expect(progress.every((update) => update.percent === undefined)).toBe(
        true
      );
    });

    it('refuses an existing output without consent, before spawning', async () => {
      const directory = await freshOutputs();
      const plan = extractPlan(directory);
      const target = plan.outputs[0]?.path ?? '';
      await writeFile(target, 'the user’s own file');
      const ffmpeg = await createFakeFfmpeg(binaries, 'ffmpeg-never', {
        outputDirectory: directory,
        content: 'clobbered',
      });

      const result = await executeRun({ ffmpeg }, plan);

      expect(result).toEqual({
        ok: false,
        error: { kind: 'output-exists', excerpt: `${target} already exists` },
      });
      expect(await readFile(target, 'utf8')).toBe('the user’s own file');
    });

    it('replaces an existing output with consent', async () => {
      const directory = await freshOutputs();
      const plan = extractPlan(directory, true);
      const target = plan.outputs[0]?.path ?? '';
      await writeFile(target, 'old');
      const ffmpeg = await createFakeFfmpeg(binaries, 'ffmpeg-overwrite', {
        outputDirectory: directory,
        content: 'new content',
      });

      const result = await executeRun({ ffmpeg }, plan);

      expect(result).toEqual({
        ok: true,
        value: { outputs: [{ outputPath: target, size: 11 }] },
      });
    });

    it('classifies a non-zero exit with the stderr tail and deletes the partial output', async () => {
      const directory = await freshOutputs();
      const plan = extractPlan(directory);
      const ffmpeg = await createFakeFfmpeg(binaries, 'ffmpeg-fails', {
        stderr: [
          'Input #0, matroska,webm',
          'sample.eng.srt: Permission denied',
        ],
        outputDirectory: directory,
        content: 'partial',
        exitCode: 1,
      });

      const result = await executeRun({ ffmpeg }, plan);

      expect(result).toEqual({
        ok: false,
        error: {
          kind: 'exit',
          exitCode: 1,
          excerpt: 'Input #0, matroska,webm\nsample.eng.srt: Permission denied',
        },
      });
      expect(await exists(plan.outputs[0]?.path ?? '')).toBe(false);
    });

    it('keeps an existing output a failed run never touched', async () => {
      const directory = await freshOutputs();
      const plan = extractPlan(directory, true);
      const target = plan.outputs[0]?.path ?? '';
      await writeFile(target, 'untouched');
      const ffmpeg = await createFakeFfmpeg(binaries, 'ffmpeg-fails-early', {
        stderr: ['Unrecognized option'],
        exitCode: 8,
      });

      const result = await executeRun({ ffmpeg }, plan);

      expect(result.ok).toBe(false);
      expect(await readFile(target, 'utf8')).toBe('untouched');
    });

    it('treats a zero exit without the output on disk as a failure (ffmpeg 9 exits 0 after a -n refusal)', async () => {
      const directory = await freshOutputs();
      const plan = extractPlan(directory);
      const ffmpeg = await createFakeFfmpeg(binaries, 'ffmpeg-refuses', {
        stderr: ["File 'sample.eng.srt' already exists. Exiting."],
      });

      const result = await executeRun({ ffmpeg }, plan);

      expect(result).toEqual({
        ok: false,
        error: {
          kind: 'exit',
          exitCode: 0,
          excerpt: `${plan.outputs[0]?.path} was not written: File 'sample.eng.srt' already exists. Exiting.`,
        },
      });
    });

    it('stops a run gracefully on abort, deletes its outputs and rethrows cancelled', async () => {
      const directory = await freshOutputs();
      const plan = extractPlan(directory);
      // Writes the output, then waits for the `q` on stdin and exits 0 —
      // as ffmpeg does; a non-zero here would mean the kill fallback fired.
      const ffmpeg = await createFakeScript(
        binaries,
        'ffmpeg-cooperative',
        [
          'for arg in "$@"; do',
          `  case "$arg" in ${JSON.stringify(directory)}/*) printf 'partial' > "$arg";; esac`,
          'done',
          'read -r line',
          '[ "$line" = q ] && exit 0',
          'exit 1',
        ].join('\n')
      );
      const controller = new AbortController();
      setTimeout(() => controller.abort(), 100);
      const started = Date.now();

      await expect(
        executeRun({ ffmpeg }, plan, { signal: controller.signal })
      ).rejects.toMatchObject({ kind: 'cancelled' });

      expect(Date.now() - started).toBeLessThan(2_500);
      expect(await exists(plan.outputs[0]?.path ?? '')).toBe(false);
    });
  });
});
