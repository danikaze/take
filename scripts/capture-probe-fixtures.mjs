#!/usr/bin/env node
/**
 * Captures ffprobe's JSON for every media asset in `tests/assets` into
 * `tests/fixtures/ffprobe/<asset>.json` — the committed fixtures the ffprobe
 * parser's unit tests run against (AGENTS.md roadmap 5.1 A). Re-run after
 * adding or regenerating an asset: `npm run fixtures:probe`.
 *
 * Uses the local `ffprobe` (or `$FFPROBE`) — a DEV tool here, never an app
 * dependency, exactly like the ffmpeg that generated the assets (roadmap
 * 3.11). ffprobe runs with `tests/assets` as its working directory and a
 * relative file name, so the JSON's `format.filename` is portable. Output is
 * written byte-for-byte as ffprobe printed it (`tests/fixtures/` is in
 * `.prettierignore` for that reason). An asset ffprobe rejects (the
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
const fixturesDir = path.join(root, 'tests', 'fixtures', 'ffprobe');
const ffprobe = process.env.FFPROBE ?? 'ffprobe';

/** Media assets only — the fixtures folder also holds handcrafted JSON. */
const MEDIA_EXTENSIONS = new Set(['.mp4', '.mkv', '.webm', '.mov', '.mka']);

await mkdir(fixturesDir, { recursive: true });
const assets = (await readdir(assetsDir))
  .filter((name) => MEDIA_EXTENSIONS.has(path.extname(name).toLowerCase()))
  .sort();

for (const asset of assets) {
  const target = path.join(fixturesDir, `${asset}.json`);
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
  } catch (error) {
    await rm(target, { force: true });
    console.log(
      `skipped ${asset}: ffprobe rejected it (${error.stderr?.trim() || error.message})`
    );
  }
}
