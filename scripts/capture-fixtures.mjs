#!/usr/bin/env node
/**
 * Captures the tool output the ffmpeg library's unit tests run against
 * (AGENTS.md roadmap 5.1 A), for every media asset in `tests/assets`:
 *
 * - `tests/fixtures/ffprobe/<asset>.json` — ffprobe's `-show_format
 *   -show_streams` JSON, what `parseProbeOutput` maps;
 * - `tests/fixtures/srt/<asset>.<index>.srt` — for each TEXT subtitle stream
 *   the JSON lists, the SRT ffmpeg writes for `-map 0:<index> -f srt`, what
 *   `parseSrt` maps.
 *
 * Re-run after adding or regenerating an asset: `npm run fixtures:capture`.
 * Uses the local `ffprobe`/`ffmpeg` (or `$FFPROBE`/`$FFMPEG`) — DEV tools
 * here, never app dependencies, exactly like the ffmpeg that generated the
 * assets (roadmap 3.11). The tools run with `tests/assets` as their working
 * directory and a relative file name, so the JSON's `format.filename` is
 * portable. Output is written byte-for-byte as printed (`tests/fixtures/` is
 * in `.prettierignore` for that reason). An asset ffprobe rejects (the
 * deliberately corrupt one) gets no fixture and a note.
 */
import { execFile } from 'node:child_process';
import console from 'node:console';
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const assetsDir = path.join(root, 'tests', 'assets');
const probeDir = path.join(root, 'tests', 'fixtures', 'ffprobe');
const srtDir = path.join(root, 'tests', 'fixtures', 'srt');
const ffprobe = process.env.FFPROBE ?? 'ffprobe';
const ffmpeg = process.env.FFMPEG ?? 'ffmpeg';

/** Media assets only — the fixtures folders also hold handcrafted files. */
const MEDIA_EXTENSIONS = new Set(['.mp4', '.mkv', '.webm', '.mov', '.mka']);

/** Subtitle codecs ffmpeg can convert to SRT (mirrors `TEXT_SUBTITLE_CODECS`). */
const TEXT_SUBTITLE_CODECS = new Set([
  'subrip',
  'srt',
  'ass',
  'ssa',
  'webvtt',
  'mov_text',
  'text',
]);

await mkdir(probeDir, { recursive: true });
await mkdir(srtDir, { recursive: true });
const assets = (await readdir(assetsDir))
  .filter((name) => MEDIA_EXTENSIONS.has(path.extname(name).toLowerCase()))
  .sort();

for (const asset of assets) {
  const target = path.join(probeDir, `${asset}.json`);
  let probe;
  try {
    const { stdout } = await run(
      ffprobe,
      [
        '-v',
        'error',
        '-print_format',
        'json',
        '-show_format',
        '-show_streams',
        '-i',
        asset,
      ],
      { cwd: assetsDir, encoding: 'utf8' }
    );
    await writeFile(target, stdout);
    console.log(`captured ${path.relative(root, target)}`);
    probe = JSON.parse(stdout);
  } catch (error) {
    await rm(target, { force: true });
    console.log(
      `skipped ${asset}: ffprobe rejected it (${error.stderr?.trim() || error.message})`
    );
    continue;
  }

  for (const stream of probe.streams ?? []) {
    if (
      stream.codec_type !== 'subtitle' ||
      !TEXT_SUBTITLE_CODECS.has(stream.codec_name)
    ) {
      continue;
    }
    const srtTarget = path.join(srtDir, `${asset}.${stream.index}.srt`);
    const { stdout } = await run(
      ffmpeg,
      [
        '-v',
        'error',
        '-i',
        asset,
        '-map',
        `0:${stream.index}`,
        '-f',
        'srt',
        'pipe:1',
      ],
      { cwd: assetsDir, encoding: 'utf8' }
    );
    await writeFile(srtTarget, stdout);
    console.log(`captured ${path.relative(root, srtTarget)}`);
  }
}
