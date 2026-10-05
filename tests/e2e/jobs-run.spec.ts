import { copyFile, readFile, stat } from 'node:fs/promises';
import path from 'node:path';

import { _electron as electron, expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

import { isFfmpegReady } from '@shared/api';
import type { AppApi, FfmpegStatus } from '@shared/api';

import { assetPath, dropFile } from './drop';
import { createUserDataDir, launchArgs } from './launch';
import { createTempDir } from './temp-dir';

/** Main's binary resolution, through the bridge (see `media-probe.spec.ts`). */
function readFfmpegStatus(window: Page): Promise<FfmpegStatus> {
  return window.evaluate(() => {
    const { appApi } = globalThis as unknown as { appApi: AppApi };
    return appApi.ffmpeg.getStatus();
  });
}

/** One Streams panel row, by its `#index` label (see `media-probe.spec.ts`). */
const streamRow = (window: Page, index: number) =>
  window.getByText(`#${index}`, { exact: true }).locator('..');

/**
 * A run card on the Jobs screen, by text it holds — the INNERMOST section
 * (the screen is a section too, and a card holds its job rows).
 */
const runCard = (window: Page, text: string) =>
  window.locator('section', { hasText: text }).last();

/** A job row inside a run card, by its headline. */
const jobRow = (card: Locator, title: string) =>
  card.locator('li', { hasText: title });

/**
 * A private copy of a `tests/assets` fixture in a fresh temp directory: a
 * run writes its outputs NEXT TO the source (roadmap 5.5's default), and
 * the repository's assets must stay untouched. The next run's setup
 * empties the e2e temp folder.
 *
 * @param fileName - The fixture's file name.
 * @returns The copy's absolute path.
 */
async function copyAsset(fileName: string): Promise<string> {
  const directory = await createTempDir('jobs');
  const target = path.join(directory, fileName);
  await copyFile(assetPath(fileName), target);
  return target;
}

/**
 * Real jobs (roadmap 5.12): a staged extraction and a staged removal on
 * the multitrack asset run through the resolved ffmpeg — needs one on the
 * machine, so it skips where none resolves. Covers:
 * - the compiler's preview: both jobs land in ONE planned run card whose
 *   command holds both outputs, previewed before anything runs
 * - "Run only this" on the extract row: it splits into a run of its own
 *   and ends `done` with the command line it ran (the extract alone), its
 *   elapsed time, ffmpeg's own log, and the SRT on disk holding the
 *   track's cues (inline tags included); the removal stays planned, its
 *   preview without the extract
 * - Run all on the remaining run: the edited copy of the source, minus the
 *   removed stream, written next to it
 * - Clear finished sweeping both
 * - an output that already exists: refused BEFORE spawning while no
 *   overwrite consent exists (roadmap 5.5's dialog is deferred) — the run
 *   fails with the reason, Retry fails the same way, Dismiss clears it, and
 *   the existing file is untouched
 */
test('previews the merged run, runs an extraction alone and a removal for real, and refuses to overwrite without consent', async () => {
  const app = await electron.launch({
    args: launchArgs(await createUserDataDir()),
  });
  const window = await app.firstWindow();
  await window.setViewportSize({ width: 1280, height: 800 });
  test.skip(
    !isFfmpegReady(await readFfmpegStatus(window)),
    'no ffmpeg/ffprobe install detected on this machine'
  );

  const source = await copyAsset('sample-multitrack.mkv');
  const outputs = path.dirname(source);
  await dropFile(
    window.getByText('Drop a video here to start working'),
    source
  );

  // Stage two jobs: extract the English subtitles (#3 — once its cue count
  // shows, the probe has answered and the row is selectable) and remove the
  // Japanese audio (#2). Each is a pending job, counted in the status bar.
  const engRow = streamRow(window, 3);
  await expect(engRow.getByText('3 cues')).toBeVisible();
  await engRow.click();
  await engRow.getByRole('button', { name: 'Extract to file' }).click();
  await expect(window.getByText('1 job pending')).toBeVisible();
  const jpnRow = streamRow(window, 2);
  await jpnRow.click();
  await jpnRow.getByRole('button', { name: 'Stage removal' }).click();
  await expect(window.getByText('2 jobs pending')).toBeVisible();

  const navRail = window.getByRole('navigation', { name: 'Screens' });
  await navRail.getByRole('button', { name: 'Jobs' }).click();
  const EXTRACT_TITLE = 'Extract stream #3 → sample-multitrack.eng.srt';
  const REMOVE_TITLE = 'Remove stream #2 → sample-multitrack.edited.mkv';

  // Both jobs read the same source, so the compiler planned ONE run: one
  // card, two rows, and a command previewing both outputs in one pass —
  // the edited copy first, then the extract. Each row offers "Run only
  // this": the run holds an output beyond the row's own.
  const planned = runCard(window, EXTRACT_TITLE);
  await expect(planned.getByText('pending', { exact: true })).toBeVisible();
  await expect(jobRow(planned, REMOVE_TITLE)).toBeVisible();
  await expect(planned).toContainText('-map -0:2 -c copy');
  await expect(planned).toContainText('-map 0:3 -c:s srt');
  await expect(
    planned.getByRole('button', { name: 'Run only this' })
  ).toHaveCount(2);

  // "Run only this" on the extract row: it splits into its own run and
  // executes at once — main resolves ffmpeg, spawns the plan, and the card
  // ends `done` with the command it ran (the extract alone, the essential
  // args without the plumbing), its elapsed time and ffmpeg's log; the SRT
  // is on disk. The removal stays planned in its card, its preview without
  // the extract.
  await jobRow(planned, EXTRACT_TITLE)
    .getByRole('button', { name: 'Run only this' })
    .click();
  const extractCard = runCard(window, EXTRACT_TITLE);
  await expect(extractCard.getByText('done', { exact: true })).toBeVisible();
  await expect(extractCard).toContainText('finished in');
  await expect(extractCard).toContainText('-map 0:3 -c:s srt');
  await expect(extractCard).not.toContainText('-map -0:2');
  await expect(extractCard).not.toContainText('-progress');
  await extractCard.getByText('ffmpeg log').click();
  await expect(extractCard.getByText('Input #0, matroska,webm')).toBeVisible();
  const extracted = path.join(outputs, 'sample-multitrack.eng.srt');
  expect(await readFile(extracted, 'utf8')).toContain('<i>Run!</i>');
  const removeCard = runCard(window, REMOVE_TITLE);
  await expect(removeCard.getByText('pending', { exact: true })).toBeVisible();
  await expect(removeCard).not.toContainText('-map 0:3');
  // A run of one job has nothing to run "only": the button is gone.
  await expect(
    removeCard.getByRole('button', { name: 'Run only this' })
  ).toHaveCount(0);
  await expect(window.getByText('1 job pending')).toBeVisible();

  // Run all: the structural job runs as the source's edited copy — every
  // stream but the removed one (and data streams), copied — next to it.
  await window.getByRole('button', { name: 'Run all' }).click();
  await expect(removeCard.getByText('done', { exact: true })).toBeVisible();
  await expect(removeCard).toContainText('-map 0 -map -0:d -map -0:2 -c copy');
  const edited = path.join(outputs, 'sample-multitrack.edited.mkv');
  expect((await stat(edited)).size).toBeGreaterThan(10_000);
  await expect(window.getByText('no background jobs')).toBeVisible();

  // Clear finished sweeps both done cards.
  await window.getByRole('button', { name: 'Clear finished' }).click();
  await expect(window.getByText('Nothing here yet')).toBeVisible();

  // Extracting the same stream again targets the file that now exists: with
  // no consent the run is refused before anything spawns and the card fails
  // with the reason. Retry re-runs it (the same refusal — too quick to
  // observe in between), Dismiss clears it, and the file is untouched.
  await navRail.getByRole('button', { name: 'Workspace' }).click();
  await engRow.click();
  await engRow.getByRole('button', { name: 'Extract to file' }).click();
  await navRail.getByRole('button', { name: 'Jobs' }).click();
  const retried = runCard(window, EXTRACT_TITLE);
  await retried.getByRole('button', { name: 'Run now' }).click();
  await expect(retried.getByText('failed', { exact: true })).toBeVisible();
  await expect(retried).toContainText('already exists');
  await retried.getByRole('button', { name: 'Retry' }).click();
  await expect(retried.getByText('failed', { exact: true })).toBeVisible();
  await retried.getByRole('button', { name: 'Dismiss' }).click();
  await expect(window.getByText('Nothing here yet')).toBeVisible();
  expect(await readFile(extracted, 'utf8')).toContain('<i>Run!</i>');

  await app.close();
});
