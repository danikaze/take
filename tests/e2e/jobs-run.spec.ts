import { execFile } from 'node:child_process';
import { copyFile, readFile, stat, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';

import { _electron as electron, expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

import { apiChannel, apiEventChannel, isFfmpegReady } from '@shared/api';
import type { AppApi, FfmpegStatus } from '@shared/api';
import type { Run } from '@shared/jobs';

import { closeAppDiscardingEdits, stubOpenDialog } from './dialogs';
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
  window.locator(`[data-stream-index="${index}"]`);

/**
 * A run card on the Jobs screen, by text it holds — the INNERMOST section
 * (the screen is a section too, and a card holds its job rows).
 */
const runCard = (window: Page, text: string) =>
  window.locator('section', { hasText: text }).last();

/** A job row inside a run card, by its headline. */
const jobRow = (card: Locator, title: string) =>
  card.locator('li', { hasText: title });

test('shows running progress in the status bar and refreshes the estimate', async () => {
  const app = await electron.launch({
    args: launchArgs(await createUserDataDir()),
  });
  try {
    const window = await app.firstWindow();
    test.skip(
      !isFfmpegReady(await readFfmpegStatus(window)),
      'no ffmpeg/ffprobe install detected'
    );
    const source = await copyAsset('sample-multitrack.mkv');
    const job = await window.evaluate((file) => {
      const { appApi } = globalThis as unknown as { appApi: AppApi };
      return appApi.jobs.create('extract-stream', {
        source: { path: file, name: 'sample-multitrack.mkv' },
        stream: { index: 1, type: 'audio', codec: 'aac' },
      });
    }, source);
    await expect(
      window.getByRole('button', { name: '1 job pending' })
    ).toBeVisible();
    const running: Run = {
      id: job.runId,
      status: 'running',
      jobIds: [job.id],
      source: job.input.source,
      startedAt: Date.now() - 20_000,
      progress: { percent: 23 },
      log: 'Processing',
    };
    await app.evaluate(
      ({ BrowserWindow }, { jobChannel, runChannel, job, running }) => {
        const contents = BrowserWindow.getAllWindows()[0]!.webContents;
        contents.send(jobChannel, { ...job, status: 'running' });
        contents.send(runChannel, running);
      },
      {
        jobChannel: apiEventChannel('jobs.changed'),
        runChannel: apiEventChannel('jobs.runChanged'),
        job,
        running,
      }
    );
    await window.getByRole('button', { name: '1 job running (23%)' }).click();
    await expect(window.getByRole('progressbar')).toHaveAttribute(
      'aria-valuenow',
      '23'
    );
    const eta = window.getByText(/^About \d+:\d{2} remaining$/);
    await expect(eta).toBeVisible();
    const initial = await eta.textContent();
    await expect(eta).not.toHaveText(initial!);
    await expect(window.getByText('ffmpeg log')).toBeVisible();
  } finally {
    await closeAppDiscardingEdits(app);
  }
});

test('discards every pending job in one card or across all pending cards', async () => {
  const app = await electron.launch({
    args: launchArgs(await createUserDataDir()),
  });
  try {
    const window = await app.firstWindow();
    const directory = await createTempDir('discard-jobs');
    const stageRemoval = (name: string, index: number) =>
      window.evaluate(
        ({ source, index }) => {
          const { appApi } = globalThis as unknown as { appApi: AppApi };
          return appApi.jobs.create('remove-stream', {
            source,
            stream: { index, type: 'audio', codec: 'aac' },
          });
        },
        { source: { path: path.join(directory, name), name }, index }
      );

    await stageRemoval('first.mkv', 1);
    await stageRemoval('first.mkv', 2);
    await stageRemoval('second.mkv', 1);
    await window
      .getByRole('navigation', { name: 'Screens' })
      .getByRole('button', { name: 'Jobs' })
      .click();

    const headerDiscard = window
      .getByRole('heading', { name: 'Jobs' })
      .locator('..')
      .getByRole('button', { name: 'Discard all', exact: true });
    const first = runCard(window, 'first.mkv');
    const second = runCard(window, 'second.mkv');
    await expect(headerDiscard).toBeVisible();
    await expect(
      second.getByRole('button', { name: 'Discard all' })
    ).toHaveCount(0);
    await first.getByRole('button', { name: 'Discard all' }).click();
    await expect(first).toHaveCount(0);
    await expect(second).toBeVisible();
    await expect(headerDiscard).toHaveCount(0);
    await window.keyboard.press('ControlOrMeta+Z');
    await expect(first).toBeVisible();
    await expect(second).toBeVisible();
    await window.keyboard.press('ControlOrMeta+Shift+Z');
    await expect(first).toHaveCount(0);

    await stageRemoval('first.mkv', 1);
    await headerDiscard.click();
    await expect(window.getByText('Nothing here yet')).toBeVisible();
    await expect(headerDiscard).toHaveCount(0);
    await window.keyboard.press('ControlOrMeta+Z');
    await expect(first).toBeVisible();
    await expect(second).toBeVisible();
    await window.keyboard.press('ControlOrMeta+Shift+Z');
    await expect(window.getByText('Nothing here yet')).toBeVisible();
  } finally {
    await closeAppDiscardingEdits(app);
  }
});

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

test('clears paired MP4 accessibility flags without losing other track kinds', async () => {
  const app = await electron.launch({
    args: launchArgs(await createUserDataDir()),
  });
  try {
    const window = await app.firstWindow();
    await window.setViewportSize({ width: 1280, height: 800 });
    const status = await readFfmpegStatus(window);
    test.skip(!isFfmpegReady(status), 'no ffmpeg/ffprobe install detected');
    const ffmpeg = status.ffmpeg.path;
    const ffprobe = status.ffprobe.path;
    if (!ffmpeg || !ffprobe) throw new Error('binary path missing after setup');
    const directory = await createTempDir('jobs');
    const source = path.join(directory, 'paired.mp4');
    await promisify(execFile)(ffmpeg, [
      '-v',
      'error',
      '-i',
      assetPath('sample-multitrack.mkv'),
      '-map',
      '0:v:0',
      '-map',
      '0:a:0',
      '-map',
      '0:s:0',
      '-c',
      'copy',
      '-c:s',
      'mov_text',
      '-disposition:a:0',
      'visual_impaired+comment',
      '-disposition:s:0',
      'hearing_impaired+forced',
      source,
    ]);
    await dropFile(
      window.getByText('Drop a video here to start working'),
      source
    );
    for (const [index, clear, enable] of [
      [1, 'Visually impaired', 'Hearing impaired'],
      [2, 'Captions', 'Descriptions'],
    ] as const) {
      const row = streamRow(window, index);
      await row.hover();
      await row.getByRole('button', { name: 'Stream info' }).click();
      const flags = window.getByRole('group', { name: 'Flags' });
      await expect(flags.getByRole('checkbox')).toHaveCount(5);
      const checkbox = flags.getByRole('checkbox', { name: clear });
      await expect(checkbox).toBeChecked();
      await checkbox.uncheck();
      await checkbox.check();
      const stage = window.getByRole('button', { name: 'Stage changes' });
      await expect(stage).toBeDisabled();
      await checkbox.uncheck();
      await flags.getByRole('checkbox', { name: enable }).check();
      await stage.click();
    }
    await window.getByRole('button', { name: 'Run jobs', exact: true }).click();
    await window
      .getByRole('navigation', { name: 'Screens' })
      .getByRole('button', { name: 'Jobs' })
      .click();
    await expect(
      runCard(window, 'Update stream metadata').getByText('done', {
        exact: true,
      })
    ).toBeVisible();
    const { stdout } = await promisify(execFile)(ffprobe, [
      '-v',
      'error',
      '-show_entries',
      'stream_disposition',
      '-of',
      'json',
      path.join(directory, 'paired.edited.mp4'),
    ]);
    const { streams } = JSON.parse(stdout);
    expect(streams[1].disposition).toMatchObject({
      comment: 1,
      visual_impaired: 0,
      descriptions: 0,
      hearing_impaired: 1,
      captions: 1,
    });
    expect(streams[2].disposition).toMatchObject({
      forced: 1,
      hearing_impaired: 0,
      captions: 0,
      visual_impaired: 1,
      descriptions: 1,
    });
  } finally {
    await closeAppDiscardingEdits(app);
  }
});

test('stages independent stream flags and preserves them on export', async () => {
  const app = await electron.launch({
    args: launchArgs(await createUserDataDir()),
  });
  try {
    const window = await app.firstWindow();
    await window.setViewportSize({ width: 1280, height: 800 });
    const status = await readFfmpegStatus(window);
    test.skip(!isFfmpegReady(status), 'no ffmpeg/ffprobe install detected');
    const ffprobe = status.ffprobe.path;
    if (!ffprobe) throw new Error('ffprobe path missing after binary setup');
    const source = await copyAsset('sample-multitrack.mkv');
    await dropFile(
      window.getByText('Drop a video here to start working'),
      source
    );
    const openFlags = async (index: number) => {
      const row = streamRow(window, index);
      await row.hover();
      await row.getByRole('button', { name: 'Stream info' }).click();
      return window.getByRole('group', { name: 'Flags' });
    };
    const stage = window.getByRole('button', { name: 'Stage changes' });
    const mkv = await openFlags(3);
    await expect(mkv.getByRole('checkbox')).toHaveCount(6);
    await expect(
      mkv.getByRole('checkbox', { name: /Lyrics|Karaoke|Captions/ })
    ).toHaveCount(0);
    await expect(mkv.getByRole('checkbox', { name: 'Original' })).toBeVisible();
    await window.keyboard.press('Escape');
    const nav = window.getByRole('navigation', { name: 'Screens' });
    for (const format of ['.mp4', 'Same as input media']) {
      await nav.getByRole('button', { name: 'Settings' }).click();
      await window.getByRole('button', { name: 'Output format' }).click();
      await window.getByRole('option', { name: format, exact: true }).click();
      await nav.getByRole('button', { name: 'Workspace' }).click();
      const flags = await openFlags(3);
      await expect(
        flags.getByRole('checkbox', { name: 'Captions' })
      ).toHaveCount(format === '.mp4' ? 1 : 0);
      await expect(
        flags.getByRole('checkbox', { name: 'Original' })
      ).toHaveCount(format === '.mp4' ? 0 : 1);
      await window.keyboard.press('Escape');
    }
    const audio = await openFlags(2);
    await expect(audio.getByRole('checkbox', { name: 'Forced' })).toHaveCount(
      0
    );
    await audio.getByRole('checkbox', { name: 'Original' }).check();
    await expect(
      audio.getByRole('checkbox', { name: 'Dubbed' })
    ).toBeDisabled();
    await audio.getByRole('checkbox', { name: 'Original' }).uncheck();
    await expect(audio.getByRole('checkbox', { name: 'Dubbed' })).toBeEnabled();
    const defaultFlag = audio.getByRole('checkbox', { name: 'Default' });
    await defaultFlag.check();
    await defaultFlag.uncheck();
    await expect(stage).toBeDisabled();
    await defaultFlag.check();
    await stage.click();
    const badge = streamRow(window, 2).getByText('default', { exact: true });
    await expect(badge).toBeVisible();
    await window.keyboard.press('ControlOrMeta+Z');
    await expect(badge).toHaveCount(0);
    await window.keyboard.press('ControlOrMeta+Shift+Z');
    await expect(badge).toBeVisible();
    await openFlags(2);
    await expect(defaultFlag).toBeChecked();
    await audio.getByRole('checkbox', { name: 'Commentary' }).check();
    await stage.click();
    const subtitle = await openFlags(3);
    await subtitle.getByRole('checkbox', { name: 'Default' }).uncheck();
    await subtitle.getByRole('checkbox', { name: 'Hearing impaired' }).check();
    await stage.click();
    await expect(
      streamRow(window, 3).getByText('sdh', { exact: true })
    ).toBeVisible();
    const extra = path.join(path.dirname(source), 'extra.forced.eng.srt');
    await writeFile(extra, '1\n00:00:00,100 --> 00:00:00,400\nExtra cue\n');
    await dropFile(window.getByRole('heading', { name: 'Preview' }), extra);
    const added = await openFlags(7);
    const forced = added.getByRole('checkbox', { name: 'Forced' });
    await expect(forced).toBeChecked();
    await forced.uncheck();
    await added.getByRole('checkbox', { name: 'Commentary' }).check();
    await stage.click();
    const video = await openFlags(0);
    await video.getByRole('checkbox', { name: 'Original' }).check();
    await stage.click();
    await window.getByRole('button', { name: 'Run jobs', exact: true }).click();
    await window
      .getByRole('navigation', { name: 'Screens' })
      .getByRole('button', { name: 'Jobs' })
      .click();
    await expect(
      runCard(window, 'Update stream metadata').getByText('done', {
        exact: true,
      })
    ).toBeVisible();
    const { stdout } = await promisify(execFile)(ffprobe, [
      '-v',
      'error',
      '-show_entries',
      'stream=index:stream_disposition',
      '-of',
      'json',
      path.join(path.dirname(source), 'sample-multitrack.edited.mkv'),
    ]);
    const { streams } = JSON.parse(stdout);
    expect(streams[0].disposition.original).toBe(1);
    expect(streams[1].disposition.default).toBe(1);
    expect(streams[2].disposition).toMatchObject({ default: 1, comment: 1 });
    expect(streams[3].disposition).toMatchObject({
      default: 0,
      hearing_impaired: 1,
    });
    expect(streams[4].disposition.default).toBe(0);
    expect(streams[7].disposition).toMatchObject({
      default: 0,
      forced: 0,
      comment: 1,
    });
    expect(streams[5].disposition).toMatchObject({ default: 0, forced: 1 });
  } finally {
    await closeAppDiscardingEdits(app);
  }
});

test('applies stream metadata and uses staged subtitle languages in Merge', async () => {
  const app = await electron.launch({
    args: launchArgs(
      await createUserDataDir({ preferredLanguageOrder: ['es', 'ja'] })
    ),
  });
  try {
    const window = await app.firstWindow();
    await window.setViewportSize({ width: 1280, height: 800 });
    const status = await readFfmpegStatus(window);
    test.skip(!isFfmpegReady(status), 'no ffmpeg/ffprobe install detected');
    const ffprobe = status.ffprobe.path;
    if (!ffprobe) throw new Error('ffprobe path missing after binary setup');
    const source = await copyAsset('sample-multitrack.mkv');
    await dropFile(
      window.getByText('Drop a video here to start working'),
      source
    );

    for (const [index, type, name, codec] of [
      [0, 'Video', 'Main video', 'h264'],
      [1, 'Audio', 'Main audio', 'AAC (Advanced Audio Coding)'],
      [3, 'Subtitle', 'Main subtitles', 'SubRip subtitle'],
    ] as const) {
      const row = streamRow(window, index);
      await row.hover();
      await row.getByRole('button', { name: 'Stream info' }).click();
      const info = window.getByRole('dialog', {
        name: `${type} stream #${index}`,
      });
      await expect(info.getByText(codec, { exact: true })).toBeVisible();
      await info.getByRole('button', { name: /Language/ }).click();
      const picker = window.getByRole('dialog', { name: 'Select language' });
      const firstLanguage = picker
        .getByRole('list')
        .getByRole('button')
        .first();
      if (type !== 'Video') {
        await expect(firstLanguage).toHaveAccessibleName('English');
        await expect(firstLanguage).toHaveAttribute('aria-pressed', 'true');
        await expect(
          picker.getByRole('button', { name: 'English', pressed: true })
        ).toHaveCount(2);
        await expect(
          picker.getByRole('list').nth(1).getByRole('button').first()
        ).toHaveAccessibleName('Spanish');
      }
      if (type === 'Audio') {
        await picker
          .getByRole('button', { name: 'Multiple languages (mul)' })
          .click();
      } else {
        await picker.getByRole('searchbox').fill('jpn');
        await picker
          .getByRole('button', { name: 'Japanese', exact: true })
          .click();
      }
      await info.getByRole('textbox', { name: 'Title' }).fill(name);
      await info.getByRole('button', { name: 'Stage changes' }).click();
      if (type === 'Video') continue;
      await expect(row).toContainText(name);
      const selector = window
        .locator('label')
        .filter({ hasText: new RegExp(`^${type}`) })
        .getByRole('button');
      await selector.click();
      const option = window.getByRole('option', { name: new RegExp(name) });
      await expect(option).toContainText(type === 'Audio' ? 'mul' : 'jpn');
      await option.click();
      await expect(selector).toContainText(name);
    }

    await expect(window.getByText('1 job pending')).toBeVisible();
    const subtitle = path.join(path.dirname(source), 'extra.srt');
    await writeFile(subtitle, '1\n00:00:00,100 --> 00:00:00,400\nExtra cue\n');
    await dropFile(window.getByRole('heading', { name: 'Preview' }), subtitle);
    const staged = streamRow(window, 7);
    await staged.hover();
    await staged.getByRole('button', { name: 'Stream info' }).click();
    const info = window.getByRole('dialog', { name: 'Subtitle stream #7' });
    await info.getByRole('button', { name: 'Language: None' }).click();
    const picker = window.getByRole('dialog', { name: 'Select language' });
    const firstLanguage = picker.getByRole('list').getByRole('button').first();
    await expect(firstLanguage).toHaveAccessibleName('Spanish');
    await expect(picker.getByRole('button', { pressed: true })).toHaveCount(0);
    const japanese = picker.getByRole('button', {
      name: 'Japanese',
      exact: true,
    });
    await japanese.click();
    await info.getByRole('button', { name: 'Language: Japanese' }).click();
    await expect(firstLanguage).toHaveAccessibleName('Japanese');
    await expect(japanese).toHaveAttribute('aria-pressed', 'true');
    await firstLanguage.click();
    await info.getByRole('button', { name: 'Language: None' }).click();
    await expect(firstLanguage).toHaveAccessibleName('Spanish');
    await japanese.click();
    await info.getByRole('button', { name: 'Stage changes' }).click();
    await expect(staged.getByText('jpn', { exact: true })).toBeVisible();
    await streamRow(window, 5).click();
    await staged.click({ modifiers: ['Control'] });
    await window
      .getByRole('button', { name: 'Merge selected subtitles' })
      .click();
    await expect(streamRow(window, 8)).toContainText('English + Japanese');
    await window.keyboard.press('ControlOrMeta+Z');
    await expect(streamRow(window, 8)).toHaveCount(0);
    await window.keyboard.press('ControlOrMeta+Z');
    await expect(staged.getByText('jpn', { exact: true })).toHaveCount(0);
    await window.keyboard.press('ControlOrMeta+Z');
    await expect(staged).toHaveCount(0);
    await window.keyboard.press('ControlOrMeta+Shift+Z');
    await expect(staged).toContainText('extra.srt');
    await window.keyboard.press('ControlOrMeta+Shift+Z');
    await expect(staged.getByText('jpn', { exact: true })).toBeVisible();
    await window.keyboard.press('ControlOrMeta+Shift+Z');
    await expect(streamRow(window, 8)).toContainText('English + Japanese');

    await window.getByRole('button', { name: 'Run jobs', exact: true }).click();
    await window
      .getByRole('navigation', { name: 'Screens' })
      .getByRole('button', { name: 'Jobs' })
      .click();
    await expect(
      runCard(window, 'Update stream metadata').getByText('done', {
        exact: true,
      })
    ).toBeVisible();
    const edited = path.join(
      path.dirname(source),
      'sample-multitrack.edited.mkv'
    );
    const { stdout } = await promisify(execFile)(ffprobe, [
      '-v',
      'error',
      '-show_entries',
      'stream=index:stream_tags=title,language',
      '-of',
      'json',
      edited,
    ]);
    expect(JSON.parse(stdout).streams).toEqual(
      expect.arrayContaining([
        { index: 0, tags: { language: 'jpn', title: 'Main video' } },
        { index: 1, tags: { language: 'mul', title: 'Main audio' } },
        { index: 3, tags: { language: 'jpn', title: 'Main subtitles' } },
        { index: 8, tags: { language: 'mul', title: 'English + Japanese' } },
      ])
    );
  } finally {
    await closeAppDiscardingEdits(app);
  }
});

test('Ctrl-click starts only the jobs from the single or bulk extract action', async () => {
  const app = await electron.launch({
    args: launchArgs(await createUserDataDir()),
  });
  try {
    const window = await app.firstWindow();
    await window.setViewportSize({ width: 1280, height: 800 });
    test.skip(
      !isFfmpegReady(await readFfmpegStatus(window)),
      'no ffmpeg/ffprobe install detected on this machine'
    );
    const source = await copyAsset('sample-multitrack.mkv');
    await dropFile(
      window.getByText('Drop a video here to start working'),
      source
    );

    const video = streamRow(window, 0);
    await video.click();
    await video.getByRole('button', { name: 'Stage removal' }).click();
    await expect(window.getByText('1 job pending')).toBeVisible();

    const englishSubtitles = streamRow(window, 3);
    await englishSubtitles.click();
    const extract = englishSubtitles.getByRole('button', {
      name: 'Extract to file',
    });
    await extract.hover();
    await expect(window.getByRole('tooltip')).toContainText(
      'Ctrl+click to start instead of queue the job'
    );
    await expect(extract.locator('[title], svg title')).toHaveCount(0);
    await extract.click({ modifiers: ['Control'] });

    const nav = window.getByRole('navigation', { name: 'Screens' });
    await nav.getByRole('button', { name: 'Jobs' }).click();
    const removal = runCard(window, 'Remove stream #0');
    await expect(
      runCard(window, 'Extract stream #3').getByText('done', { exact: true })
    ).toBeVisible();
    await expect(removal.getByText('pending', { exact: true })).toBeVisible();

    await nav.getByRole('button', { name: 'Workspace' }).click();
    await streamRow(window, 1).click();
    await streamRow(window, 2).click({ modifiers: ['Control'] });
    await window
      .getByRole('button', { name: 'Extract selected streams' })
      .click({ modifiers: ['Control'] });

    await nav.getByRole('button', { name: 'Jobs' }).click();
    for (const index of [1, 2]) {
      await expect(
        runCard(window, `Extract stream #${index}`).getByText('done', {
          exact: true,
        })
      ).toBeVisible();
    }
    await expect(removal.getByText('pending', { exact: true })).toBeVisible();
  } finally {
    await closeAppDiscardingEdits(app);
  }
});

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
 * - Run jobs from Workspace: the edited copy of the source, minus the
 *   removed stream, written next to it
 * - Clear finished sweeping both
 * - an output that already exists: refused BEFORE spawning while no
 *   overwrite consent exists (roadmap 5.5's dialog is deferred) — the run
 *   fails with the reason, Retry fails the same way, Dismiss clears it, and
 *   the existing file is untouched
 */
test('previews the merged run, runs an extraction alone and a removal for real, and refuses to overwrite without consent', async () => {
  const app = await electron.launch({
    args: launchArgs(await createUserDataDir({ afterSave: 'revert' })),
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
  const audioSelector = window
    .locator('label')
    .filter({ hasText: /^Audio/ })
    .getByRole('button');
  await audioSelector.click();
  await window.getByRole('option', { name: /^#2 / }).click();
  await jpnRow.click();
  await jpnRow.getByRole('button', { name: 'Stage removal' }).click();
  await expect(window.getByText('2 jobs pending')).toBeVisible();
  await expect(audioSelector).toContainText(/^#1 /);
  await audioSelector.click();
  await expect(window.getByRole('option', { name: /^#2 / })).toHaveCount(0);
  await window.keyboard.press('Escape');
  await window.keyboard.press('ControlOrMeta+Z');
  await expect(window.getByText('1 job pending')).toBeVisible();
  await window.keyboard.press('ControlOrMeta+Shift+Z');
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
  await expect(planned).toContainText('-map -0:2');
  await expect(planned).toContainText('-c copy');
  await expect(planned).toContainText('-map 0:3');
  await expect(planned).toContainText('-c:s srt');
  await expect(
    planned.locator('pre').filter({ hasText: '-map 0:3' })
  ).toHaveCSS('user-select', 'text');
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
  await expect(extractCard).toContainText('-map 0:3');
  await expect(extractCard).toContainText('-c:s srt');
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

  // Run jobs from Workspace: the structural job runs as the edited copy — every
  // stream but the removed one (and data streams), copied — next to it.
  await navRail.getByRole('button', { name: 'Workspace' }).click();
  const runJobs = window.getByRole('button', { name: 'Run jobs', exact: true });
  await runJobs.click();
  await expect(
    window.getByRole('group', { name: 'Workspace panels' })
  ).toBeVisible();
  await expect(runJobs).toHaveCount(0);
  await navRail.getByRole('button', { name: 'Jobs' }).click();
  await expect(removeCard.getByText('done', { exact: true })).toBeVisible();
  await expect(removeCard).toContainText('-map 0 -map -0:d -map -0:2');
  await expect(removeCard).toContainText('-c copy');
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

  await closeAppDiscardingEdits(app);
});

/** A two-cue SRT — a cue count none of the multitrack asset's tracks has. */
const ADDED_SRT = `1
00:00:00,500 --> 00:00:02,000
Bonjour.

2
00:00:02,500 --> 00:00:04,000
Au revoir.
`;

for (const westernFirst of [true, false]) {
  test(
    'matches a Western subtitle copy staged ' +
      (westernFirst ? 'first' : 'last'),
    async () => {
      const app = await electron.launch({
        args: launchArgs(await createUserDataDir()),
      });
      try {
        const window = await app.firstWindow();
        test.skip(
          !isFfmpegReady(await readFfmpegStatus(window)),
          'no ffmpeg/ffprobe install detected'
        );
        const source = await copyAsset('sample-multitrack.mkv');
        const western = path.join(path.dirname(source), 'western.srt');
        const unicode = path.join(path.dirname(source), 'unicode.srt');
        const text =
          '1\n00:00:00,000 --> 00:00:01,000\n♪ Esta canción es para ti ♪\n\n2\n00:00:01,000 --> 00:00:02,000\nEl café de Ōta.\n';
        await writeFile(western, text.replace(/[♪Ō]/g, '?'), 'latin1');
        await writeFile(unicode, text);
        await dropFile(
          window.getByText('Drop a video here to start working'),
          source
        );
        await expect(streamRow(window, 3).getByText('3 cues')).toBeVisible();
        await dropFile(
          window.getByRole('heading', { name: 'Streams' }),
          westernFirst ? [western, unicode] : [unicode, western]
        );
        await expect(
          streamRow(window, 8).getByLabel('Duplicate subtitle')
        ).toBeVisible();
        await expect(
          streamRow(window, 7).getByLabel('Duplicate subtitle')
        ).toHaveCount(0);
      } finally {
        await closeAppDiscardingEdits(app);
      }
    }
  );
}

test('marks later matching subtitle streams while leaving the first unmarked', async () => {
  const app = await electron.launch({
    args: launchArgs(await createUserDataDir({ afterSave: 'open' })),
  });
  const window = await app.firstWindow();
  await window.setViewportSize({ width: 1280, height: 800 });
  test.skip(
    !isFfmpegReady(await readFfmpegStatus(window)),
    'no ffmpeg/ffprobe install detected on this machine'
  );

  const source = await copyAsset('sample-multitrack.mkv');
  const directory = path.dirname(source);
  const matchesEmbedded = path.join(directory, 'matches-embedded.srt');
  const firstExternal = path.join(directory, 'first.srt');
  const secondExternal = path.join(directory, 'second.srt');
  await Promise.all([
    copyFile(
      path.resolve('tests/fixtures/srt/sample-multitrack.mkv.3.srt'),
      matchesEmbedded
    ),
    writeFile(firstExternal, ADDED_SRT),
    writeFile(secondExternal, ADDED_SRT),
  ]);

  await dropFile(
    window.getByText('Drop a video here to start working'),
    source
  );
  await expect(streamRow(window, 3).getByText('3 cues')).toBeVisible();
  const preview = window.getByRole('heading', { name: 'Preview' });
  await dropFile(preview, matchesEmbedded);
  await expect(
    streamRow(window, 7).getByLabel('Duplicate subtitle')
  ).toBeVisible();
  await expect(
    streamRow(window, 3).getByLabel('Duplicate subtitle')
  ).toHaveCount(0);

  await dropFile(window.getByRole('heading', { name: 'Streams' }), [
    firstExternal,
    secondExternal,
  ]);
  await expect(streamRow(window, 8)).toContainText('first.srt');
  await expect(streamRow(window, 9)).toContainText('second.srt');
  const secondWarning = streamRow(window, 9).getByLabel('Duplicate subtitle');
  await expect(secondWarning).toBeVisible();
  await expect(
    streamRow(window, 8).getByLabel('Duplicate subtitle')
  ).toHaveCount(0);
  await secondWarning.hover();
  await expect(window.getByRole('tooltip')).toHaveText(
    'This subtitle is duplicated. It matches stream #8.'
  );

  const nav = window.getByRole('navigation', { name: 'Screens' });
  await nav.getByRole('button', { name: 'Jobs' }).click();
  await window.getByRole('button', { name: 'Run now' }).click();
  await expect(window.getByText('done', { exact: true })).toBeVisible();
  await nav.getByRole('button', { name: 'Workspace' }).click();
  await expect(window.locator('video')).toHaveAttribute(
    'src',
    /sample-multitrack\.edited\.mkv$/
  );
  const embeddedWarnings = window.getByLabel('Duplicate subtitle');
  await expect(embeddedWarnings).toHaveCount(2);
  await expect(
    streamRow(window, 3).getByLabel('Duplicate subtitle')
  ).toHaveCount(0);
  await closeAppDiscardingEdits(app);
});

/**
 * Picking a subtitle or dropping an audio file onto a loaded video stages
 * a stream on that video, and the subtitle add runs for real
 * (needs ffmpeg, so it skips like the test above). Covers:
 * - no "discard unsaved changes?" question and no "Unsupported file"
 *   dialog: the video stays loaded and each file becomes a staged row after
 *   the source's seven streams, the audio file as an audio row
 * - both adds in the source's one planned run, the command mapping both
 *   extra inputs
 * - the subtitle add running alone (the audio's junk bytes discarded): the
 *   edited copy, reopened, lists a new SRT track holding the picked
 *   file's two cues
 * (The empty state rejecting these files is `video-playback.spec.ts`'s.)
 */
async function openEncodingDialog(window: Page) {
  await window.getByRole('button', { name: 'More subtitle actions' }).click();
  await window.getByRole('menuitem', { name: 'Open with encoding' }).click();
  return window.getByRole('dialog', { name: 'Open with encoding' });
}

async function selectEncoding(window: Page, name: string | RegExp) {
  const dialog = await openEncodingDialog(window);
  await dialog.getByRole('button', { name: 'Encoding', exact: true }).click();
  await window.getByRole('option', { name }).click();
  await dialog.getByRole('button', { name: 'Accept' }).click();
}

test('corrects an embedded legacy subtitle and replaces it in the edited copy', async () => {
  const app = await electron.launch({
    args: launchArgs(await createUserDataDir()),
  });
  try {
    const window = await app.firstWindow();
    const status = await readFfmpegStatus(window);
    test.skip(!isFfmpegReady(status), 'no ffmpeg/ffprobe install detected');
    const { path: ffmpeg } = status.ffmpeg;
    const { path: ffprobe } = status.ffprobe;
    if (!ffmpeg || !ffprobe) throw new Error('Missing FFmpeg tools');
    const dir = await createTempDir('embedded-encoding');
    const input = path.join(dir, 'legacy.srt');
    const source = path.join(dir, 'bad.mkv');
    const output = path.join(dir, 'bad.edited.mkv');
    await writeFile(
      input,
      '1\n00:00:00,500 --> 00:00:02,000\nEspa\xf1ol\n\n2\n00:00:02,100 --> 00:00:04,000\nCaf\xe9\n',
      'latin1'
    );
    const run = promisify(execFile);
    await run(ffmpeg, [
      '-v',
      'error',
      '-i',
      assetPath('sample-multitrack.mkv'),
      '-i',
      input,
      '-map',
      '0:v:0',
      '-map',
      '0:a:0',
      '-map',
      '1:s:0',
      '-map',
      '0:s:0',
      '-c',
      'copy',
      '-metadata:s:s:0',
      'language=spa',
      source,
    ]);
    await dropFile(
      window.getByText('Drop a video here to start working'),
      source
    );
    await expect(streamRow(window, 2)).toContainText('2 cues');
    await streamRow(window, 2).click();
    const broken = window.getByRole('cell', { name: 'Espa�ol' });
    const fixed = window.getByRole('cell', { name: 'Español' });
    await expect(broken).toBeVisible();
    await selectEncoding(window, 'UTF-8');
    await expect(window.getByRole('alert')).toContainText(
      'Could not read all cues'
    );
    await window
      .getByRole('dialog', { name: 'Open with encoding' })
      .getByRole('button', { name: 'Cancel' })
      .click();
    await expect(broken).toBeVisible();
    await selectEncoding(window, /Windows 1252/);
    await expect(fixed).toBeVisible();
    await expect(streamRow(window, 2)).toContainText('edited');
    await expect(
      window.getByText('WINDOWS-1252 → UTF-8', { exact: true })
    ).toBeVisible();
    await window.keyboard.press('ControlOrMeta+z');
    await expect(broken).toBeVisible();
    await window.keyboard.press('ControlOrMeta+Shift+z');
    await expect(fixed).toBeVisible();
    await selectEncoding(window, 'Original track');
    await expect(broken).toBeVisible();
    await selectEncoding(window, 'Auto-detect');
    await expect(fixed).toBeVisible();
    await window.getByRole('button', { name: 'Run jobs', exact: true }).click();
    await window
      .getByRole('navigation', { name: 'Screens' })
      .getByRole('button', { name: 'Jobs' })
      .click();
    await expect(
      window.getByText('done', { exact: true }).first()
    ).toBeVisible();
    const { stdout } = await run(ffmpeg, [
      '-v',
      'error',
      '-i',
      output,
      '-map',
      '0:2',
      '-f',
      'srt',
      'pipe:1',
    ]);
    expect(stdout).toContain('Español');
    expect(stdout).toContain('Café');
    const tracks = await run(ffprobe, [
      '-v',
      'error',
      '-select_streams',
      's',
      '-show_entries',
      'stream=index:stream_tags=language',
      '-of',
      'json',
      output,
    ]);
    expect(JSON.parse(tracks.stdout).streams).toMatchObject([
      { index: 2, tags: { language: 'spa' } },
      { index: 3 },
    ]);
  } finally {
    await closeAppDiscardingEdits(app);
  }
});

test('reopens staged subtitles from the original bytes after a decoding error', async () => {
  const app = await electron.launch({
    args: launchArgs(await createUserDataDir()),
  });
  try {
    const window = await app.firstWindow();
    test.skip(
      !isFfmpegReady(await readFfmpegStatus(window)),
      'no ffmpeg/ffprobe install detected'
    );
    const source = await copyAsset('sample-multitrack.mkv');
    const subtitle = path.join(path.dirname(source), 'western.es.srt');
    await writeFile(
      subtitle,
      '1\n00:00:00,000 --> 00:00:01,000\nEspa\xf1ol\n\n2\n00:00:01,000 --> 00:00:02,000\nHola\n',
      'latin1'
    );
    await dropFile(
      window.getByText('Drop a video here to start working'),
      source
    );
    await expect(streamRow(window, 3).getByText('3 cues')).toBeVisible();
    await stubOpenDialog(app, subtitle);
    await window.getByRole('button', { name: 'Add', exact: true }).click();
    await streamRow(window, 7).click();
    await unlink(subtitle);
    const cell = (name: string) =>
      window.getByRole('cell', { name, exact: true });
    await expect(cell('Español')).toBeVisible();
    await expect(cell('Hola')).toBeVisible();
    const warning = window.getByRole('img', {
      name: 'Subtitle encoding warning',
    });
    await expect(warning).toHaveCount(0);
    await expect(
      window.getByText('WINDOWS-1252 → UTF-8', { exact: true })
    ).toBeVisible();
    await selectEncoding(window, 'UTF-8');
    await expect(cell('Espa�ol')).toBeVisible();
    const heading = window.locator('header').filter({ has: warning });
    await expect(heading).toContainText('UTF-8');
    await expect(heading).not.toContainText('→');
    await warning.hover();
    await expect(window.getByRole('tooltip')).toContainText(
      "The charset couldn't be detected."
    );
    const dialog = await openEncodingDialog(window);
    const encoding = dialog.getByRole('button', {
      name: 'Encoding',
      exact: true,
    });
    await encoding.click();
    await expect(window.getByRole('option', { name: /Original/ })).toHaveCount(
      0
    );
    const western = window.getByRole('option', { name: /Windows 1252/ });
    await expect(western).toHaveCSS(
      'font-size',
      await encoding.evaluate((element) => {
        const browser = globalThis as unknown as {
          getComputedStyle: (node: unknown) => { fontSize: string };
        };
        return browser.getComputedStyle(element).fontSize;
      })
    );
    await western.click();
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(cell('Espa�ol')).toBeVisible();
    await selectEncoding(window, /Windows 1252/);
    await expect(cell('Español')).toBeVisible();
    await expect(warning).toHaveCount(0);
    await expect(
      window.getByText('WINDOWS-1252 → UTF-8', { exact: true })
    ).toBeVisible();
    await window.keyboard.press('ControlOrMeta+z');
    await expect(cell('Espa�ol')).toBeVisible();
    await window.keyboard.press('ControlOrMeta+Shift+z');
    await expect(cell('Español')).toBeVisible();
    await selectEncoding(window, 'Auto-detect');
    await expect(cell('Español')).toBeVisible();
    await window.getByRole('button', { name: 'Run jobs', exact: true }).click();
    await window
      .getByRole('navigation', { name: 'Screens' })
      .getByRole('button', { name: 'Jobs' })
      .click();
    await expect(
      window.getByText('done', { exact: true }).first()
    ).toBeVisible();
    const ffmpeg = (await readFfmpegStatus(window)).ffmpeg.path;
    if (!ffmpeg) throw new Error('No FFmpeg path');
    const { stdout } = await promisify(execFile)(ffmpeg, [
      '-v',
      'error',
      '-xerror',
      '-i',
      path.join(path.dirname(source), 'sample-multitrack.edited.mkv'),
      '-map',
      '0:7',
      '-f',
      'srt',
      'pipe:1',
    ]);
    expect(stdout).toContain('Español');
    expect(stdout).toContain('Hola');
  } finally {
    await closeAppDiscardingEdits(app);
  }
});

test('reopens staged subtitles in Japanese after an unreadable selection', async () => {
  const app = await electron.launch({
    args: launchArgs(await createUserDataDir()),
  });
  try {
    const window = await app.firstWindow();
    test.skip(
      !isFfmpegReady(await readFfmpegStatus(window)),
      'no ffmpeg/ffprobe install detected'
    );
    const source = await copyAsset('sample-multitrack.mkv');
    const subtitle = path.join(path.dirname(source), 'jis.ja.srt');
    await writeFile(
      subtitle,
      Buffer.concat([
        Buffer.from('1\n00:00:00,000 --> 00:00:01,000\n'),
        Buffer.from('1b244224332473244b2441244f1b2842', 'hex'),
        Buffer.from('\n'),
      ])
    );
    await dropFile(
      window.getByText('Drop a video here to start working'),
      source
    );
    await expect(streamRow(window, 3).getByText('3 cues')).toBeVisible();
    await stubOpenDialog(app, subtitle);
    await window.getByRole('button', { name: 'Add', exact: true }).click();
    await streamRow(window, 7).click();
    const greeting = window.getByRole('cell', {
      name: 'こんにちは',
      exact: true,
    });
    await expect(greeting).toBeVisible();
    await expect(
      window.getByText('ISO-2022-JP → UTF-8', { exact: true })
    ).toBeVisible();
    await selectEncoding(window, 'UTF-16 LE');
    await expect(
      window.getByText('The cues of this stream could not be read.')
    ).toBeVisible();
    await expect(window.getByText(/Select a row \(or a block/)).toHaveCount(0);
    await selectEncoding(window, /ISO-2022-JP/);
    await expect(greeting).toBeVisible();
  } finally {
    await closeAppDiscardingEdits(app);
  }
});

test('adds the first cue to an empty SRT', async () => {
  const app = await electron.launch({
    args: launchArgs(await createUserDataDir()),
  });
  try {
    const window = await app.firstWindow();
    test.skip(
      !isFfmpegReady(await readFfmpegStatus(window)),
      'no ffmpeg/ffprobe install detected'
    );
    const source = await copyAsset('sample-multitrack.mkv');
    const subtitle = path.join(path.dirname(source), 'empty.eng.srt');
    await writeFile(subtitle, '');
    await dropFile(
      window.getByText('Drop a video here to start working'),
      source
    );
    await expect(streamRow(window, 3).getByText('3 cues')).toBeVisible();
    await stubOpenDialog(app, subtitle);
    await window.getByRole('button', { name: 'Add', exact: true }).click();
    await streamRow(window, 7).click();
    await expect(
      window.getByRole('button', { name: 'Add cue', exact: true })
    ).toBeEnabled();
    await window.keyboard.press('n');
    await window.locator('textarea').fill('First cue');
    await expect(streamRow(window, 7)).toContainText('1 cue · edited');
    await expect(window.getByRole('cell', { name: 'First cue' })).toBeVisible();
    await window.getByRole('button', { name: 'Run jobs', exact: true }).click();
    await window
      .getByRole('navigation', { name: 'Screens' })
      .getByRole('button', { name: 'Jobs' })
      .click();
    await expect(
      runCard(window, 'Add empty.eng.srt').getByText('done', { exact: true })
    ).toBeVisible();
    await window.getByRole('button', { name: 'Clear finished' }).click();
    await window
      .getByRole('navigation', { name: 'Screens' })
      .getByRole('button', { name: 'Workspace' })
      .click();
    await expect(streamRow(window, 7)).toContainText('1 cue · edited');
    await expect(window.getByRole('cell', { name: 'First cue' })).toBeVisible();
    await expect(
      window.getByRole('button', { name: 'Run jobs', exact: true })
    ).toHaveCount(0);
    await expect(window.getByText('no background jobs')).toBeVisible();
    const runJobs = window.getByRole('button', {
      name: 'Run jobs',
      exact: true,
    });
    await window.locator('textarea').fill('Changed after saving');
    await expect(runJobs).toBeEnabled();
    await window.locator('textarea').fill('First cue');
    await expect(runJobs).toHaveCount(0);
    await window.getByRole('button', { name: 'Close file' }).click();
    await expect(window.getByRole('heading', { name: 'Preview' })).toHaveCount(
      0
    );
  } finally {
    await closeAppDiscardingEdits(app);
  }
});

test('undoes each cue text edit as one operation', async () => {
  const app = await electron.launch({
    args: launchArgs(await createUserDataDir()),
  });
  try {
    const window = await app.firstWindow();
    await window.setViewportSize({ width: 1280, height: 800 });
    test.skip(
      !isFfmpegReady(await readFfmpegStatus(window)),
      'no ffmpeg/ffprobe install detected'
    );
    const source = await copyAsset('sample-multitrack.mkv');
    await dropFile(
      window.getByText('Drop a video here to start working'),
      source
    );
    await streamRow(window, 3).click();
    const panel = window
      .getByRole('heading', { name: 'Subtitles' })
      .locator('../..');
    const first = panel.getByRole('row', { name: /Where are we/ });
    const last = panel.getByRole('row', { name: /Run!/ });
    const editor = panel.locator('textarea');
    await first.click();
    const firstText = await editor.inputValue();
    await editor.fill('');
    await editor.pressSequentially('First revision');
    await streamRow(window, 3)
      .getByRole('button', { name: 'Extract to file' })
      .click();
    await expect(window.getByText('2 jobs pending')).toBeVisible();
    await last.click();
    const lastText = await editor.inputValue();
    await editor.fill('');
    await editor.pressSequentially('Last revision');

    await editor.press('ControlOrMeta+Z');
    await expect(editor).toHaveValue(lastText);
    await expect(
      panel.getByRole('row', { name: /First revision/ })
    ).toBeVisible();
    await expect(window.getByText('2 jobs pending')).toBeVisible();
    await editor.press('ControlOrMeta+Z');
    await expect(window.getByText('1 job pending')).toBeVisible();
    await expect(
      panel.getByRole('row', { name: /First revision/ })
    ).toBeVisible();
    await editor.press('ControlOrMeta+Z');
    await expect(first).toContainText(firstText);
    await expect(window.getByText('1 job pending')).toHaveCount(0);

    await editor.press('ControlOrMeta+Shift+Z');
    await expect(
      panel.getByRole('row', { name: /First revision/ })
    ).toBeVisible();
    await expect(editor).toHaveValue(lastText);
    await editor.press('ControlOrMeta+Shift+Z');
    await expect(window.getByText('2 jobs pending')).toBeVisible();
    await expect(editor).toHaveValue(lastText);
    await editor.press('ControlOrMeta+Shift+Z');
    await expect(editor).toHaveValue('Last revision');
    await expect(window.getByText('2 jobs pending')).toBeVisible();
  } finally {
    await closeAppDiscardingEdits(app);
  }
});

test('deletes selected subtitle cues and updates the pending job on undo and redo', async () => {
  const app = await electron.launch({
    args: launchArgs(await createUserDataDir()),
  });
  try {
    const window = await app.firstWindow();
    await window.setViewportSize({ width: 1280, height: 800 });
    test.skip(
      !isFfmpegReady(await readFfmpegStatus(window)),
      'no ffmpeg/ffprobe install detected'
    );
    const source = await copyAsset('sample-multitrack.mkv');
    await dropFile(
      window.getByText('Drop a video here to start working'),
      source
    );
    await streamRow(window, 3).click();
    const panel = window
      .getByRole('heading', { name: 'Subtitles' })
      .locator('../..');
    const first = panel.getByRole('row', { name: /Where are we/ });
    const middle = panel.getByRole('row', { name: /Someone.s coming/ });
    const last = panel.getByRole('row', { name: /Run!/ });
    await expect(last).toBeVisible();

    await window.keyboard.press('Delete');
    await expect(first).toBeVisible();
    await expect(middle).toBeVisible();
    await expect(last).toBeVisible();
    await expect(window.getByText('1 job pending')).toHaveCount(0);

    await first.click();
    await last.click({ modifiers: ['Control'] });
    await expect(panel.getByRole('row', { selected: true })).toHaveCount(2);
    await window.keyboard.press('Delete');
    await expect(first).toHaveCount(0);
    await expect(last).toHaveCount(0);
    await expect(middle).toHaveAttribute('aria-selected', 'true');
    await expect(window.getByText('1 job pending')).toBeVisible();

    await window.keyboard.press('ControlOrMeta+Z');
    await expect(first).toBeVisible();
    await expect(last).toBeVisible();
    await expect(middle).toHaveAttribute('aria-selected', 'true');
    await expect(window.getByText('1 job pending')).toHaveCount(0);

    await window.keyboard.press('ControlOrMeta+Shift+Z');
    await expect(first).toHaveCount(0);
    await expect(last).toHaveCount(0);
    await expect(window.getByText('1 job pending')).toBeVisible();

    await window.keyboard.press('ControlOrMeta+Z');
    await expect(first).toBeVisible();
    await expect(last).toBeVisible();
    await expect(window.getByText('1 job pending')).toHaveCount(0);

    await middle.click();
    await window.keyboard.press('Delete');
    await expect(middle).toHaveCount(0);
    await window.keyboard.press('ControlOrMeta+Shift+Z');
    await expect(first).toBeVisible();
    await expect(last).toBeVisible();
    await expect(middle).toHaveCount(0);
  } finally {
    await closeAppDiscardingEdits(app);
  }
});

test('selects all cues matching Find and replace', async () => {
  const app = await electron.launch({
    args: launchArgs(await createUserDataDir()),
  });
  try {
    const window = await app.firstWindow();
    await window.setViewportSize({ width: 1280, height: 800 });
    test.skip(
      !isFfmpegReady(await readFfmpegStatus(window)),
      'no ffmpeg/ffprobe install detected'
    );
    const source = await copyAsset('sample-multitrack.mkv');
    await dropFile(
      window.getByText('Drop a video here to start working'),
      source
    );
    await streamRow(window, 3).click();
    const panel = window
      .getByRole('heading', { name: 'Subtitles' })
      .locator('../..');
    const firstBlock = window.getByRole('button', { name: 'Where are we?' });
    const center = window.getByRole('button', { name: 'Center', exact: true });
    await center.click();
    await expect(center).toHaveAttribute('aria-pressed', 'false');

    await panel.getByRole('button', { name: 'More subtitle actions' }).click();
    await window.getByRole('menuitem', { name: 'Find and replace' }).click();
    const dialog = window.getByRole('dialog', { name: 'Find and replace' });
    const find = dialog.getByLabel('Find', { exact: true });
    const selectAll = dialog.getByRole('button', { name: 'Select all' });
    await expect(selectAll).toBeDisabled();

    // Both "are" and "Quiet" contain a lowercase e. The first match is active.
    await find.fill('E');
    await selectAll.click();
    await expect(panel.locator('textarea')).toHaveValue('Where are we?');

    await dialog.getByRole('checkbox', { name: 'Match case' }).click();
    await selectAll.click();
    await expect(dialog.getByRole('status')).toHaveText(
      'No cues matched the given text.'
    );

    await dialog.getByRole('button', { name: 'Close' }).click();
    await expect(panel.getByRole('row', { selected: true })).toHaveCount(2);
    await expect(panel.getByRole('row', { name: /Run!/ })).toHaveAttribute(
      'aria-selected',
      'false'
    );
    await expect(firstBlock).toHaveAttribute('aria-pressed', 'true');
    const seek = window.getByRole('slider', { name: 'Seek' });
    await expect
      .poll(async () => Number(await seek.getAttribute('aria-valuenow')))
      .toBeCloseTo(500, 3);
    await expect(center).toHaveAttribute('aria-pressed', 'true');
  } finally {
    await closeAppDiscardingEdits(app);
  }
});

test('pastes copied cues at the playhead after opening another media file', async () => {
  const app = await electron.launch({
    args: launchArgs(await createUserDataDir()),
  });
  try {
    const window = await app.firstWindow();
    await window.setViewportSize({ width: 1280, height: 800 });
    test.skip(
      !isFfmpegReady(await readFfmpegStatus(window)),
      'no ffmpeg/ffprobe install detected'
    );
    const welcome = window.getByText('Drop a video here to start working');
    const panel = window
      .getByRole('heading', { name: 'Subtitles' })
      .locator('../..');
    const first = panel.getByRole('row', { name: /Where are we/ });
    const middle = panel.getByRole('row', { name: /Someone.s coming/ });

    await dropFile(welcome, await copyAsset('sample-multitrack.mkv'));
    await streamRow(window, 3).click();
    await middle.click();
    await first.click({ modifiers: ['ControlOrMeta'] });
    await window.keyboard.press('ControlOrMeta+c');
    await window.keyboard.press('ControlOrMeta+w');

    await dropFile(welcome, await copyAsset('sample-multitrack.mkv'));
    await streamRow(window, 3).click();
    await middle.click();
    const editor = panel.locator('textarea');
    await editor.focus();
    for (const key of ['c', 'v']) {
      await editor.dispatchEvent('keydown', {
        key,
        bubbles: true,
        ctrlKey: process.platform !== 'darwin',
        metaKey: process.platform === 'darwin',
      });
    }
    await expect(first).toHaveCount(1);
    await expect(middle).toHaveCount(1);
    await expect(editor).toHaveValue("Quiet. Someone's coming.");

    await window.getByRole('heading', { name: 'Subtitles' }).click();
    await window.keyboard.press('2');
    await expect(window.getByRole('heading', { name: 'Jobs' })).toBeVisible();
    await window.keyboard.press('ControlOrMeta+v');
    await window.keyboard.press('1');
    await expect(first).toHaveCount(1);

    await window.keyboard.press('ControlOrMeta+v');
    const pastedFirst = first.and(panel.locator('[aria-selected="true"]'));
    const pastedMiddle = middle.and(panel.locator('[aria-selected="true"]'));
    await expect(pastedFirst).toContainText('00:00:02.500');
    await expect(pastedFirst).toContainText('00:00:04.000');
    await expect(pastedMiddle).toContainText('00:00:04.500');
    await expect(pastedMiddle).toContainText('00:00:06.000');
    await expect(window.getByText('1 job pending')).toBeVisible();
  } finally {
    await closeAppDiscardingEdits(app);
  }
});

test('stages embedded subtitle edits from cue row actions', async () => {
  const app = await electron.launch({
    args: launchArgs(await createUserDataDir({ afterSave: 'revert' })),
  });
  try {
    const window = await app.firstWindow();
    await window.setViewportSize({ width: 1280, height: 800 });
    test.skip(
      !isFfmpegReady(await readFfmpegStatus(window)),
      'no ffmpeg/ffprobe install detected'
    );
    const source = await copyAsset('sample-multitrack.mkv');
    await dropFile(
      window.getByText('Drop a video here to start working'),
      source
    );
    await streamRow(window, 3).click();
    const panel = window
      .getByRole('heading', { name: 'Subtitles' })
      .locator('../..');
    const first = panel.getByRole('row', { name: /Where are we/ });
    const unchangedRow = panel.getByRole('row', { name: /Run!/ });
    const unchangedBlock = window.getByRole('button', {
      name: 'Run!',
      exact: true,
    });
    for (const target of [unchangedRow, unchangedBlock]) {
      await target.evaluate((element) => {
        (
          element as unknown as {
            setAttribute: (key: string, value: string) => void;
          }
        ).setAttribute('data-test-original-node', 'true');
      });
    }
    await first.click();
    const details = panel.locator('textarea');
    await details.fill('First revision');
    await expect(window.getByText('1 job pending')).toBeVisible();
    await details.fill('Second revision');
    await expect(window.getByText('1 job pending')).toBeVisible();
    await details.fill('Where are we?');
    await expect(
      window.getByRole('button', { name: 'Run jobs', exact: true })
    ).toHaveCount(0);
    const openSubtitleActions = () =>
      panel.getByRole('button', { name: 'More subtitle actions' }).click();
    await details.fill('Where where WHERE?');
    // The fourth cue's zero-based index matches the stream index (3).
    await unchangedRow.hover();
    await unchangedRow.getByRole('button', { name: 'Add cue after' }).click();
    await expect(details).toHaveValue('');
    await details.evaluate((element) => {
      (
        element as unknown as {
          setAttribute: (key: string, value: string) => void;
        }
      ).setAttribute('data-test-original-node', 'true');
    });
    await openSubtitleActions();
    await window.getByRole('menuitem', { name: 'Find and replace' }).click();
    const findReplace = window.getByRole('dialog', {
      name: 'Find and replace',
    });
    await findReplace.getByLabel('Find', { exact: true }).fill('where');
    const findNext = findReplace.getByRole('button', { name: 'Find next' });
    const replaceMatch = findReplace.getByRole('button', {
      name: 'Replace',
      exact: true,
    });
    const expectSelection = async (start: number, end: number) => {
      await expect(details).toHaveJSProperty('selectionStart', start);
      await expect(details).toHaveJSProperty('selectionEnd', end);
    };
    await expect(replaceMatch).toBeDisabled();
    const findPrevious = findReplace.getByRole('button', {
      name: 'Find previous',
    });
    await findPrevious.click();
    await expect(details).toHaveCount(1);
    await expect(details).toHaveAttribute('data-test-original-node', 'true');
    await expectSelection(12, 17);
    await findPrevious.click();
    await expectSelection(6, 11);
    await findPrevious.click();
    await expectSelection(0, 5);
    await findReplace.getByLabel('Replace with').fill('there');
    await replaceMatch.click();
    await expect(details).toHaveValue('there where WHERE?');
    await expectSelection(0, 5);
    await findReplace.getByRole('checkbox', { name: 'Match case' }).click();
    await findNext.click();
    await expectSelection(6, 11);
    await findReplace.getByRole('button', { name: 'Replace all' }).click();
    await expect(details).toHaveValue('there there WHERE?');
    await expectSelection(6, 11);
    await findReplace.getByLabel('Find', { exact: true }).fill('WHERE');
    await findReplace.getByLabel('Replace with').fill('');
    await findNext.click();
    await expectSelection(12, 17);
    await expect(panel.locator('mark')).toHaveText('WHERE');
    await replaceMatch.click();
    await expect(details).toHaveValue('there there ?');
    await expectSelection(12, 12);
    await expect(panel.locator('mark')).toHaveCount(0);
    await expect(replaceMatch).toBeDisabled();
    await findReplace.getByRole('button', { name: 'Close' }).click();
    await details.press('ControlOrMeta+f');
    await expect(findReplace.getByLabel('Find', { exact: true })).toBeVisible();
    await findReplace.getByRole('button', { name: 'Close' }).click();
    await details.fill('Revision to revert');
    await expect(window.getByText('1 job pending')).toBeVisible();
    await openSubtitleActions();
    await window
      .getByRole('menuitem', { name: 'Revert subtitle edits' })
      .click();
    await window.getByRole('button', { name: 'Revert all edits' }).click();
    await expect(first).toBeVisible();
    await expect(
      window.getByRole('button', { name: 'Run jobs', exact: true })
    ).toHaveCount(0);
    const openConvertFps = async () => {
      await openSubtitleActions();
      await window.getByRole('menuitem', { name: 'Convert fps' }).click();
    };
    await openConvertFps();
    const convertDialog = window.getByRole('dialog', { name: 'Convert fps' });
    const fromRate = convertDialog.getByRole('button', {
      name: 'From',
      exact: true,
    });
    const toRate = convertDialog.getByRole('button', {
      name: 'To',
      exact: true,
    });
    const convert = convertDialog.getByRole('button', {
      name: 'Convert',
      exact: true,
    });
    await expect(fromRate).toHaveText('Select…');
    await expect(toRate).toHaveText('25 fps');
    await expect(convert).toBeDisabled();
    await convert.locator('..').hover();
    await expect(window.getByRole('tooltip')).toHaveText(
      'Select a From and To frame rate.'
    );
    await fromRate.click();
    await window.getByRole('option', { name: '30 fps', exact: true }).click();
    await convert.click();
    await first.click();
    await expect(panel.getByLabel('Start', { exact: true })).toHaveValue(
      '00:00:00.600'
    );
    await expect(panel.getByLabel('End', { exact: true })).toHaveValue(
      '00:00:02.400'
    );
    await openConvertFps();
    await expect(fromRate).toHaveText('25 fps');
    await expect(toRate).toHaveText('25 fps');
    await expect(convert).toBeDisabled();
    await toRate.click();
    await expect(window.getByRole('option').last()).toHaveText('Custom');
    await window.getByRole('option', { name: 'Custom', exact: true }).click();
    const customTo = convertDialog.getByRole('textbox', {
      name: 'To custom FPS',
    });
    await expect(customTo).toBeVisible();
    await expect(customTo).toHaveAttribute('maxlength', '12');
    await expect(convert).toBeDisabled();
    await customTo.fill('0');
    await expect(convert).toBeDisabled();
    await customTo.fill('1000');
    await expect(convert).toBeDisabled();
    await customTo.fill('24.5');
    await customTo.press('e');
    await expect(customTo).toHaveValue('24.5');
    await fromRate.click();
    await window.getByRole('option', { name: 'Custom', exact: true }).click();
    const customFrom = convertDialog.getByRole('textbox', {
      name: 'From custom FPS',
    });
    await expect(customFrom).toHaveAttribute('maxlength', '12');
    await expect(convert).toBeDisabled();
    await customFrom.fill('24.50');
    await expect(convert).toBeDisabled();
    await customFrom.fill('25');
    await convert.click();
    await expect(panel.getByLabel('Start', { exact: true })).toHaveValue(
      '00:00:00.612'
    );
    await openConvertFps();
    await expect(fromRate).toHaveText('24.5 fps');
    await convertDialog.getByRole('button', { name: 'Cancel' }).click();
    await openSubtitleActions();
    await window
      .getByRole('menuitem', { name: 'Revert subtitle edits' })
      .click();
    await window.getByRole('button', { name: 'Revert all edits' }).click();
    await openConvertFps();
    await expect(fromRate).toHaveText('Select…');
    const distributeFromTimeline = window.getByRole('button', {
      name: 'Distribute selected cues',
    });
    const distribute = convertDialog.getByRole('button', {
      name: 'Distribute',
      exact: true,
    });
    await expect(distribute).toBeDisabled();
    await distribute.locator('..').hover();
    await expect(window.getByRole('tooltip')).toHaveText(
      'Select at least three cues to distribute.'
    );
    await convertDialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(distributeFromTimeline).toBeDisabled();
    const startTime = panel.getByLabel('Start', { exact: true });
    const endTime = panel.getByLabel('End', { exact: true });
    const middleCue = panel.getByRole('row', { name: /Someone.s coming/ });
    const lastCue = panel.getByRole('row', { name: /Run!/ });
    await middleCue.click();
    await startTime.fill('00:00:02.800');
    await lastCue.click();
    await startTime.fill('00:00:05.000');
    await openConvertFps();
    await expect(distribute).toBeDisabled();
    await distribute.locator('..').hover();
    await expect(window.getByRole('tooltip')).toHaveText(
      'Select at least three cues to distribute.'
    );
    await convertDialog.getByRole('button', { name: 'Cancel' }).click();
    await middleCue.hover();
    await middleCue.getByRole('button', { name: 'Add cue after' }).click();
    await details.fill('Between anchors');
    await lastCue.hover();
    await lastCue.getByRole('button', { name: 'Add cue after' }).click();
    await details.fill('After anchors');
    const afterStart = await startTime.inputValue();
    const afterEnd = await endTime.inputValue();
    const insideCue = panel.getByRole('row', { name: /Between anchors/ });
    await middleCue.click();
    await lastCue.click({ modifiers: ['Control'] });
    await insideCue.click({ modifiers: ['Control'] });
    await window.keyboard.press('ControlOrMeta+d');
    await panel.getByRole('row', { name: /After anchors/ }).click();
    await expect(startTime).toHaveValue(afterStart);
    await expect(endTime).toHaveValue(afterEnd);
    await lastCue.click();
    await expect(startTime).toHaveValue('00:00:05.000');
    await expect(endTime).toHaveValue('00:00:05.800');
    await middleCue.click();
    await expect(startTime).toHaveValue('00:00:02.800');
    await expect(endTime).toHaveValue('00:00:04.000');
    await panel.getByRole('row', { name: /Between anchors/ }).click();
    await expect(startTime).toHaveValue('00:00:04.450');
    await expect(endTime).toHaveValue('00:00:05.550');
    await first.click();
    await expect(startTime).toHaveValue('00:00:00.500');
    await expect(endTime).toHaveValue('00:00:02.000');
    await openConvertFps();
    await expect(distribute).toBeDisabled();
    await convertDialog.getByRole('button', { name: 'Cancel' }).click();
    await startTime.fill('00:00:00.600');
    await insideCue.click();
    await startTime.fill('00:00:04.750');
    await middleCue.click({ modifiers: ['Control'] });
    await first.click({ modifiers: ['Control'] });
    await expect(distributeFromTimeline).toBeEnabled();
    await distributeFromTimeline.click();
    await insideCue.click();
    await expect(startTime).toHaveValue('00:00:04.750');
    await expect(endTime).toHaveValue('00:00:05.550');
    await middleCue.click();
    await expect(startTime).toHaveValue('00:00:03.016');
    await expect(endTime).toHaveValue('00:00:04.277');
    await lastCue.click();
    await expect(startTime).toHaveValue('00:00:05.000');
    await expect(endTime).toHaveValue('00:00:05.800');
    await openSubtitleActions();
    await window
      .getByRole('menuitem', { name: 'Revert subtitle edits' })
      .click();
    await window.getByRole('button', { name: 'Revert all edits' }).click();
    await first.hover();
    await first.getByRole('button', { name: 'Add cue after' }).click();
    await expect(details).toHaveValue('');
    await expect(panel.getByLabel('Start', { exact: true })).toHaveValue(
      '00:00:02.000'
    );
    await details.fill('Inserted cue');
    const removed = panel.getByRole('row', { name: /Someone.s coming/ });
    await removed.hover();
    await removed.getByRole('button', { name: 'Remove cue' }).click();
    await expect(removed).toHaveCount(0);
    await expect(details).toHaveValue('Inserted cue');
    await expect(unchangedRow).toHaveAttribute(
      'data-test-original-node',
      'true'
    );
    await expect(unchangedBlock).toHaveAttribute(
      'data-test-original-node',
      'true'
    );
    await panel.getByRole('row', { name: /Run!/ }).click();
    await panel.getByLabel('Start', { exact: true }).fill('00:00:00.250');
    await expect(panel.getByRole('row').nth(1)).toContainText('Run!');
    await expect(
      panel.getByRole('row').nth(1).getByRole('cell').first()
    ).toHaveText('1');
    await expect(details).toHaveValue('<i>Run!</i>');
    await expect(streamRow(window, 3)).toContainText('3 cues · edited');
    await expect(window.getByText('1 job pending')).toBeVisible();
    await streamRow(window, 4).click();
    await streamRow(window, 4)
      .getByRole('button', { name: 'Stage removal' })
      .click();
    await window
      .getByRole('button', { name: 'Reorder subtitle stream 5' })
      .press('ArrowUp');
    await expect(window.getByText('3 jobs pending')).toBeVisible();
    await window.getByRole('button', { name: 'Run jobs', exact: true }).click();
    await window
      .getByRole('navigation', { name: 'Screens' })
      .getByRole('button', { name: 'Jobs' })
      .click();
    await expect(
      runCard(window, 'Edit subtitle #3').getByText('done', { exact: true })
    ).toBeVisible();
    const pathToOutput = path.join(
      path.dirname(source),
      'sample-multitrack.edited.mkv'
    );
    await window
      .getByRole('navigation', { name: 'Screens' })
      .getByRole('button', { name: 'Workspace' })
      .click();
    await dropFile(
      window.getByRole('heading', { name: 'Preview' }),
      pathToOutput
    );
    await expect(streamRow(window, 3)).toContainText('English (forced)');
    await expect(streamRow(window, 4)).toContainText('English');
    await expect(streamRow(window, 5)).not.toContainText('Japanese');
    await expect(streamRow(window, 6)).toHaveCount(0);
    const [untouched, result] = await window.evaluate(async (file) => {
      const { appApi } = globalThis as unknown as { appApi: AppApi };
      return Promise.all([
        appApi.media.readSubtitles(file, 3),
        appApi.media.readSubtitles(file, 4),
      ]);
    }, pathToOutput);
    expect(untouched).toEqual({
      ok: true,
      cues: [{ start: 4500, end: 5800, text: '[sign: EXIT]' }],
    });
    expect(result).toEqual({
      ok: true,
      cues: [
        { start: 250, end: 5800, text: '<i>Run!</i>' },
        { start: 500, end: 2000, text: 'Where are we?' },
        { start: 2000, end: 2500, text: 'Inserted cue' },
      ],
    });
  } finally {
    await closeAppDiscardingEdits(app);
  }
});

test('adds streams through the picker and drop, then runs the subtitle add', async () => {
  const app = await electron.launch({
    args: launchArgs(await createUserDataDir({ afterSave: 'revert' })),
  });
  const window = await app.firstWindow();
  await window.setViewportSize({ width: 1280, height: 800 });
  test.skip(
    !isFfmpegReady(await readFfmpegStatus(window)),
    'no ffmpeg/ffprobe install detected on this machine'
  );

  const source = await copyAsset('sample-multitrack.mkv');
  const outputs = path.dirname(source);
  const subtitle = path.join(outputs, 'ar.srt');
  const arabicSrt = ADDED_SRT.replace('Bonjour.', 'مرحبًا.')
    .replace('00:00:02,500', '00:00:01,500')
    .replace('Au revoir.', 'وداعًا.');
  await writeFile(subtitle, arabicSrt);
  // Never run (discarded below): only its extension matters for the drop.
  const audio = path.join(outputs, 'commentary.m4a');
  await writeFile(audio, Buffer.from([1, 2, 3]));
  await dropFile(
    window.getByText('Drop a video here to start working'),
    source
  );
  await expect(streamRow(window, 3).getByText('3 cues')).toBeVisible();

  // The subtitle: staged as stream #7 — nothing asked, the video stays.
  const preview = window.getByRole('heading', { name: 'Preview' });
  await stubOpenDialog(app, subtitle);
  await window.getByRole('button', { name: 'Add', exact: true }).click();
  const subtitleRow = streamRow(window, 7);
  await expect(subtitleRow).toContainText('ar.srt');
  await expect(subtitleRow.getByText('ara', { exact: true })).toBeVisible();
  await expect(subtitleRow.locator('svg[data-country="SA"]')).toBeVisible();
  await expect(subtitleRow.locator('svg[data-country="EG"]')).toBeVisible();
  await expect(subtitleRow.getByText('staged', { exact: true })).toBeVisible();
  await expect(window.getByText('1 job pending')).toBeVisible();
  await expect(window.getByRole('dialog')).toHaveCount(0);
  await expect(window.locator('video')).toHaveAttribute(
    'src',
    /sample-multitrack\.mkv$/
  );
  const previewPanel = preview.locator('../..');
  const subtitleSelect = previewPanel.getByRole('button', {
    name: 'Subtitle',
    exact: true,
  });
  await subtitleSelect.click();
  await window.getByRole('option', { name: /ar\.srt/ }).click();
  await subtitleRow.click();
  const subtitles = window
    .getByRole('heading', { name: 'Subtitles' })
    .locator('../..');
  await expect(subtitles.getByText('مرحبًا.', { exact: true })).toBeVisible();
  await expect(subtitles.getByText('وداعًا.', { exact: true })).toBeVisible();
  const subtitleActions = subtitles.getByRole('button', {
    name: 'More subtitle actions',
  });
  await subtitleActions.click();
  const revert = window.getByRole('menuitem', {
    name: 'Revert subtitle edits',
    exact: true,
  });
  await expect(revert).toBeDisabled();
  await window.keyboard.press('Escape');
  const firstOverlayCue = previewPanel.getByText('مرحبًا.', { exact: true });
  const secondOverlayCue = previewPanel.getByText('وداعًا.', { exact: true });
  await subtitles.getByRole('cell', { name: 'وداعًا.', exact: true }).click();
  await expect(firstOverlayCue).toBeVisible();
  await expect(secondOverlayCue).toBeVisible();
  await subtitles
    .locator('textarea')
    .fill('{\\an8\\b1\\i1\\u1\\s1\\fnArial\\fs24\\1c&H0000FF&}وداعًا.');
  await expect(secondOverlayCue).toBeVisible();
  await expect(secondOverlayCue).toHaveCSS('color', 'rgb(255, 0, 0)');
  await expect(secondOverlayCue).toHaveCSS('font-size', '24px');
  await expect(secondOverlayCue).toHaveCSS('font-family', 'Arial');
  await expect(secondOverlayCue).toHaveCSS('font-weight', '700');
  await expect(secondOverlayCue).toHaveCSS('font-style', 'italic');
  const firstCueBox = (await firstOverlayCue.boundingBox())!;
  const secondCueBox = (await secondOverlayCue.boundingBox())!;
  expect(secondCueBox.y).toBeLessThan(firstCueBox.y);
  await subtitles.locator('textarea').fill('وداعًا.');
  await subtitles.getByRole('cell', { name: 'مرحبًا.', exact: true }).click();
  await expect(firstOverlayCue).toBeVisible();
  await expect(secondOverlayCue).toHaveCount(0);
  await subtitles.locator('textarea').fill('مرحبًا بك.');
  await expect(
    previewPanel.getByText('مرحبًا بك.', { exact: true })
  ).toBeVisible();
  await subtitles.getByRole('button', { name: '+', exact: true }).click();
  await subtitleActions.click();
  await expect(revert).toBeEnabled();
  await window.keyboard.press('Escape');
  await expect(subtitleRow).toContainText('edited');
  await expect(window.getByText('1 job pending')).toBeVisible();
  expect(await readFile(subtitle, 'utf8')).toBe(arabicSrt);

  // Dropping the same subtitle deduplicates against the picker job. The
  // audio file stages as stream #8, an audio row.
  await dropFile(preview, subtitle);
  await dropFile(preview, audio);
  const audioRow = streamRow(window, 8);
  await expect(audioRow).toContainText('commentary.m4a');
  await expect(audioRow.getByText('m4a', { exact: true })).toBeVisible();
  await expect(window.getByText('2 jobs pending')).toBeVisible();

  // Both adds share the source's edited copy: one planned run, one
  // command mapping both extra inputs.
  const navRail = window.getByRole('navigation', { name: 'Screens' });
  await navRail.getByRole('button', { name: 'Jobs' }).click();
  const ADD_SUBTITLE_TITLE = 'Add ar.srt → sample-multitrack.edited.mkv';
  const ADD_AUDIO_TITLE = 'Add commentary.m4a → sample-multitrack.edited.mkv';
  const planned = runCard(window, ADD_SUBTITLE_TITLE);
  await expect(jobRow(planned, ADD_AUDIO_TITLE)).toBeVisible();
  await expect(planned).toContainText('-map 1:0');
  await expect(planned).toContainText('-map 2:0');

  // Discard the junk audio, run the subtitle add: done, next to the source.
  await jobRow(planned, ADD_AUDIO_TITLE)
    .getByRole('button', { name: 'Discard' })
    .click();
  await expect(jobRow(planned, ADD_AUDIO_TITLE)).toHaveCount(0);
  await expect(planned).not.toContainText('-map 2:0');
  await writeFile(subtitle, arabicSrt.replace('مرحبًا.', 'Changed on disk.'));
  await planned.getByRole('button', { name: 'Run now' }).click();
  await expect(planned.getByText('done', { exact: true })).toBeVisible();
  const edited = path.join(outputs, 'sample-multitrack.edited.mkv');
  expect((await stat(edited)).size).toBeGreaterThan(10_000);

  // The edited copy holds the added track: opened (nothing is unsaved any
  // more, so it replaces the source at once), the new SRT track holds the
  // picked file's two cues and the original SRT tracks are unchanged.
  await navRail.getByRole('button', { name: 'Workspace' }).click();
  await expect(subtitles.getByText('مرحبًا.', { exact: true })).toHaveCount(0);
  await dropFile(preview, edited);
  await expect(window.locator('video')).toHaveAttribute(
    'src',
    /sample-multitrack\.edited\.mkv$/
  );
  const streams = window
    .locator('section', {
      has: window.getByRole('heading', { name: 'Streams' }),
    })
    .last();
  await expect(streams.getByText('srt', { exact: true })).toHaveCount(4);
  await expect(
    streamRow(window, 7).getByText('srt', { exact: true })
  ).toBeVisible();
  await expect(streams.getByText('2 cues')).toBeVisible();
  await expect(
    streamRow(window, 7).getByText('ara', { exact: true })
  ).toBeVisible();
  const remuxed = await window.evaluate((file) => {
    const { appApi } = globalThis as unknown as { appApi: AppApi };
    return appApi.media.readSubtitles(file, 7);
  }, edited);
  expect(remuxed).toEqual({
    ok: true,
    cues: [
      { start: 600, end: 2100, text: 'مرحبًا بك.' },
      { start: 1600, end: 4100, text: 'وداعًا.' },
    ],
  });

  await closeAppDiscardingEdits(app);
});

test('loads embedded subtitles together and then enables Merge', async () => {
  const app = await electron.launch({
    args: launchArgs(await createUserDataDir()),
  });
  try {
    const window = await app.firstWindow();
    test.skip(
      !isFfmpegReady(await readFfmpegStatus(window)),
      'no ffmpeg/ffprobe install detected on this machine'
    );
    await app.evaluate(
      ({ ipcMain }, channel) => {
        const gatedRead = new Promise<void>((resolve) => {
          ipcMain.once('test:release-subtitle-tracks', () => resolve());
        });
        ipcMain.removeHandler(channel);
        ipcMain.handle(
          channel,
          async (_event, _path: string, indexes: number[]) => {
            if (indexes.join(',') !== '3,4,5') {
              throw new Error(
                `Expected one read for tracks 3, 4, and 5, got ${indexes}`
              );
            }
            await gatedRead;
            return {
              ok: true,
              cuesByStream: new Map(
                indexes.map((index) => [
                  index,
                  [{ start: 500, end: 1000, text: 'Cue' }],
                ])
              ),
            };
          }
        );
      },
      apiChannel('media', 'readSubtitleTracks')
    );
    await dropFile(
      window.getByText('Drop a video here to start working'),
      await copyAsset('sample-multitrack.mkv')
    );
    await streamRow(window, 3).click();
    const rowTop = (await streamRow(window, 3).boundingBox())?.y;
    await streamRow(window, 5).click({ modifiers: ['Control'] });
    const merge = window.getByRole('button', {
      name: 'Merge selected subtitles',
    });
    await expect(merge).toBeVisible();
    await expect(merge).toBeDisabled();
    const add = window.getByRole('button', { name: 'Add', exact: true });
    const height = (await add.boundingBox())?.height;
    const filter = window.getByRole('button', { name: /^Filter streams:/ });
    const extract = window.getByRole('button', {
      name: 'Extract selected streams',
    });
    for (const control of [filter, extract, merge]) {
      expect((await control.boundingBox())?.height).toBe(height);
    }
    expect((await streamRow(window, 3).boundingBox())?.y).toBe(rowTop);

    await app.evaluate(({ ipcMain }) => {
      ipcMain.emit('test:release-subtitle-tracks');
    });
    await expect(merge).toBeEnabled();
    await expect(streamRow(window, 3).getByText('1 cue')).toBeVisible();
    await expect(streamRow(window, 5).getByText('1 cue')).toBeVisible();
    await expect(streamRow(window, 4).getByText('1 cue')).toBeVisible();
  } finally {
    await closeAppDiscardingEdits(app);
  }
});

test('merges selected subtitles and exports the staged SRT independently', async () => {
  const app = await electron.launch({
    args: launchArgs(await createUserDataDir({ afterSave: 'revert' })),
  });
  try {
    const window = await app.firstWindow();
    await window.setViewportSize({ width: 1280, height: 800 });
    test.skip(
      !isFfmpegReady(await readFfmpegStatus(window)),
      'no ffmpeg/ffprobe install detected on this machine'
    );
    const source = await copyAsset('sample-multitrack.mkv');
    await dropFile(
      window.getByText('Drop a video here to start working'),
      source
    );

    const merge = window.getByRole('button', {
      name: 'Merge selected subtitles',
    });
    await streamRow(window, 3).click();
    await expect(merge).toHaveCount(0);
    await streamRow(window, 4).click({ modifiers: ['Control'] });
    await expect(merge).toBeEnabled();
    await streamRow(window, 2).click({ modifiers: ['Control'] });
    await expect(merge).toHaveCount(0);
    await streamRow(window, 2).click({ modifiers: ['Control'] });

    await merge.click();
    const staged = streamRow(window, 7);
    await expect(staged.getByText('staged')).toBeVisible();
    await window.keyboard.press('ControlOrMeta+Z');
    await expect(staged).toHaveCount(0);
    await window.keyboard.press('ControlOrMeta+Shift+Z');
    await expect(staged.getByText('staged')).toBeVisible();
    const mergedFlags = (row: Locator) =>
      row
        .getByText('mul', { exact: true })
        .locator('..')
        .locator(':scope > span')
        .first();
    await expect(mergedFlags(staged).locator(':scope > *')).toHaveCount(2);
    await expect(
      mergedFlags(staged).locator(':scope > span svg[data-country="US"]')
    ).toBeVisible();
    await expect(
      mergedFlags(staged).locator(':scope > svg[data-country="JP"]')
    ).toBeVisible();
    await expect(
      staged.getByText('English + Japanese', { exact: true })
    ).toBeVisible();
    await expect(staged.getByText('6 cues')).toBeVisible();

    await staged.click();
    const subtitleHeader = window
      .getByRole('heading', { name: 'Subtitles' })
      .locator('..');
    await expect(
      subtitleHeader.getByText('stream #7 · srt · mul', { exact: true })
    ).toBeVisible();
    await expect(
      subtitleHeader.locator('svg[data-country="US"]')
    ).toBeVisible();
    await expect(
      subtitleHeader.locator('svg[data-country="JP"]')
    ).toBeVisible();
    const timeline = window
      .locator('section', {
        has: window.getByRole('heading', { name: 'Timeline' }),
      })
      .last();
    const upperCue = timeline.getByRole('button', { name: 'Where are we?' });
    const lowerCue = timeline.getByRole('button', { name: 'ここはどこだ？' });
    await expect(upperCue).toBeVisible();
    await expect(lowerCue).toBeVisible();
    await expect(upperCue).toHaveAttribute('lang', 'eng');
    await expect(lowerCue).toHaveAttribute('lang', 'jpn');
    const upperBlock = (await upperCue.boundingBox())!;
    const lowerBlock = (await lowerCue.boundingBox())!;
    expect(lowerBlock.y - (upperBlock.y + upperBlock.height)).toBe(4);
    expect(lowerBlock.height).toBeCloseTo(upperBlock.height, 0);
    expect(lowerBlock.x).toBeCloseTo(upperBlock.x, 0);
    await lowerCue.click();
    await expect(lowerCue).toHaveClass(/\bbg-accent(?:\s|$)/);
    await upperCue.click();
    await expect(upperCue).toHaveClass(/\bbg-accent(?:\s|$)/);
    const laterEnglish = timeline.getByRole('button', { name: 'Run!' });
    const laterJapanese = timeline.getByRole('button', { name: '走れ！' });
    await expect(laterEnglish).toHaveAttribute('lang', 'eng');
    await expect(laterJapanese).toHaveAttribute('lang', 'jpn');
    expect((await laterEnglish.boundingBox())?.y).toBe(upperBlock.y);
    expect((await laterJapanese.boundingBox())?.y).toBe(lowerBlock.y);

    const nav = window.getByRole('navigation', { name: 'Screens' });
    const subtitles = window
      .getByRole('heading', { name: 'Subtitles' })
      .locator('../..');
    const firstJapanese = subtitles.getByRole('row', {
      name: /ここはどこだ？/,
    });
    const secondEnglish = subtitles.getByRole('row', {
      name: /Quiet. Someone's coming/,
    });
    const warning = /\bbg-danger-soft\b/;
    const chooseWarning = async (name: string) => {
      await nav.getByRole('button', { name: 'Settings' }).click();
      await window
        .getByRole('button', { name: 'Warn on overlapping cues' })
        .click();
      await window.getByRole('option', { name, exact: true }).click();
      await nav.getByRole('button', { name: 'Workspace' }).click();
    };

    await expect(firstJapanese).not.toHaveClass(warning);
    await chooseWarning('Always');
    await expect(firstJapanese).toHaveClass(warning);
    await chooseWarning('Only within the same language');
    await expect(firstJapanese).not.toHaveClass(warning);
    const duration = subtitles.getByRole('textbox', { name: /Duration/ });
    await duration.fill('2.5');
    await expect(secondEnglish).toHaveClass(warning);
    await expect(firstJapanese).not.toHaveClass(warning);
    await chooseWarning('Never');
    await expect(secondEnglish).not.toHaveClass(warning);
    await duration.fill('1.5');

    await staged
      .getByRole('button', { name: 'Extract to file' })
      .click({ modifiers: ['Control'] });

    await nav.getByRole('button', { name: 'Jobs' }).click();
    const addTitle = 'Add English + Japanese';
    await expect(
      runCard(window, addTitle).getByText('pending', { exact: true })
    ).toBeVisible();
    await expect(
      runCard(window, 'Extract stream #7').getByText('done', { exact: true })
    ).toBeVisible();

    const exported = await readFile(
      path.join(path.dirname(source), 'sample-multitrack.merged.srt'),
      'utf8'
    );
    expect(exported.replaceAll('\r\n', '\n').trim()).toBe(`1
00:00:00,500 --> 00:00:02,000
Where are we?

2
00:00:00,500 --> 00:00:02,000
ここはどこだ？

3
00:00:02,500 --> 00:00:04,000
Quiet. Someone's coming.

4
00:00:02,500 --> 00:00:04,000
静かに。誰か来る。

5
00:00:04,500 --> 00:00:05,800
<i>Run!</i>

6
00:00:04,500 --> 00:00:05,800
走れ！`);

    await nav.getByRole('button', { name: 'Workspace' }).click();
    await staged.getByRole('button', { name: 'Stage removal' }).click();
    await streamRow(window, 3).click();
    await streamRow(window, 4).click({ modifiers: ['Control'] });
    await merge.click({ modifiers: ['Control'] });

    await nav.getByRole('button', { name: 'Jobs' }).click();
    await expect(
      runCard(window, addTitle).getByText('done', { exact: true })
    ).toBeVisible();
    const edited = path.join(
      path.dirname(source),
      'sample-multitrack.edited.mkv'
    );
    await nav.getByRole('button', { name: 'Workspace' }).click();
    await dropFile(window.getByRole('heading', { name: 'Preview' }), edited);
    const embeddedMerge = streamRow(window, 7);
    await expect(embeddedMerge.getByText('6 cues')).toBeVisible();
    await expect(mergedFlags(embeddedMerge).locator(':scope > *')).toHaveCount(
      2
    );
    await expect(
      mergedFlags(embeddedMerge).locator(':scope > svg[data-country="JP"]')
    ).toBeVisible();
    await expect(
      embeddedMerge.getByText('English + Japanese', { exact: true })
    ).toBeVisible();
  } finally {
    await closeAppDiscardingEdits(app);
  }
});

for (const [sourceExtension, extension] of [
  ['mp4', 'mp4'],
  ['mkv', 'mkv'],
  ['mp4', 'mkv'],
  ['mkv', 'mp4'],
] as const) {
  test(`remuxes overlapping merged subtitles from ${sourceExtension} to ${extension} without prompting`, async () => {
    const app = await electron.launch({
      args: launchArgs(await createUserDataDir({ afterSave: 'revert' })),
    });
    try {
      const window = await app.firstWindow();
      const status = await readFfmpegStatus(window);
      test.skip(
        !isFfmpegReady(status) || !status.ffmpeg.path,
        'no ffmpeg/ffprobe install detected on this machine'
      );
      const fixtureName = `sample-h264.${sourceExtension}`;
      const source = await copyAsset(fixtureName);
      await dropFile(
        window.getByText('Drop a video here to start working'),
        source
      );
      const preview = window.getByRole('heading', { name: 'Preview' });
      const stagedTracks = [
        { start: 500, end: 2000, text: '<i>Who am I?</i>' },
        { start: 750, end: 2500, text: '私は誰だ' },
      ];
      await expect(streamRow(window, 1)).toBeVisible();
      for (const [index, cue] of stagedTracks.entries()) {
        const input = path.join(path.dirname(source), `track-${index}.srt`);
        const timing =
          index === 0
            ? '00:00:00,500 --> 00:00:02,000'
            : '00:00:00,750 --> 00:00:02,500';
        await writeFile(input, `1\n${timing}\n${cue.text}\n`);
        await dropFile(preview, input);
        await streamRow(window, index + 2).click({ modifiers: ['Control'] });
      }
      await window
        .getByRole('button', { name: 'Merge selected subtitles' })
        .click();
      await expect(window.getByRole('dialog')).toHaveCount(0);

      const nav = window.getByRole('navigation', { name: 'Screens' });
      if (sourceExtension !== extension) {
        await nav.getByRole('button', { name: 'Settings' }).click();
        const format = window.getByRole('button', { name: 'Output format' });
        await expect(format).toHaveText('Same as input media');
        await format.click();
        await window
          .getByRole('option', { name: `.${extension}`, exact: true })
          .click();
        await expect(format).toHaveText(`.${extension}`);
      }
      await nav.getByRole('button', { name: 'Jobs' }).click();
      const merged = runCard(window, 'Add Unknown language + Unknown language');
      const editedName = `sample-h264.edited.${extension}`;
      await expect(merged).toContainText(editedName);
      await expect(merged).toContainText(
        extension === 'mp4' ? 'mov_text' : '-max_interleave_delta 0'
      );
      await merged.getByRole('button', { name: 'Run now' }).click();
      await expect(merged.getByText('done', { exact: true })).toBeVisible();
      await expect(
        jobRow(
          merged,
          `Add Unknown language + Unknown language → ${editedName}`
        )
      ).toBeVisible();

      const edited = path.join(path.dirname(source), editedName);
      expect(await readFile(source)).toEqual(
        await readFile(assetPath(fixtureName))
      );
      await nav.getByRole('button', { name: 'Workspace' }).click();
      await dropFile(preview, edited);
      await expect(
        streamRow(window, 4).getByText(
          extension === 'mp4' ? '3 cues' : '2 cues'
        )
      ).toBeVisible();
      await expect(
        streamRow(window, 4).getByText('Unknown language + Unknown language', {
          exact: true,
        })
      ).toBeVisible();
      await streamRow(window, 4).click();
      const video = window.locator('video');
      await expect
        .poll(() => video.evaluate((element) => element.duration))
        .toBeGreaterThan(2.5);
      const duration = await video.evaluate((element) => element.duration);
      const seekBar = await window.getByRole('slider').first().boundingBox();
      if (!seekBar) throw new Error('seek bar has no layout box');
      await window.mouse.click(
        seekBar.x + seekBar.width / duration,
        seekBar.y + seekBar.height / 2
      );
      const previewOverlay = video.locator('..');
      await expect(previewOverlay).toContainText('Who am I?');
      await expect(previewOverlay).toContainText('私は誰だ');
      // Inspect raw timestamps. The ordinary reader normalizes to the file's
      // start, which can be negative because of AAC priming.
      const ffmpeg = status.ffmpeg.path;
      if (!ffmpeg) throw new Error('ffmpeg path missing after binary setup');
      const { stdout } = await promisify(execFile)(ffmpeg, [
        '-v',
        'error',
        '-copyts',
        '-i',
        edited,
        '-map',
        '0:4',
        '-f',
        'srt',
        'pipe:1',
      ]);
      expect(stdout.replaceAll('\r\n', '\n').trim()).toBe(
        extension === 'mkv'
          ? `1
00:00:00,500 --> 00:00:02,000
<i>Who am I?</i>

2
00:00:00,750 --> 00:00:02,500
私は誰だ`
          : `1
00:00:00,500 --> 00:00:00,750
<i>Who am I?</i>

2
00:00:00,750 --> 00:00:02,000
<i>Who am I?</i>
私は誰だ

3
00:00:02,000 --> 00:00:02,500
私は誰だ`
      );
    } finally {
      await closeAppDiscardingEdits(app);
    }
  });
}

test('undoes and redoes an entire Organize operation', async () => {
  const app = await electron.launch({
    args: launchArgs(
      await createUserDataDir({
        preferredLanguageOrder: ['ja'],
        organizeRemoveTitleMatches: ['forced'],
      })
    ),
  });
  try {
    const window = await app.firstWindow();
    test.skip(
      !isFfmpegReady(await readFfmpegStatus(window)),
      'no ffmpeg/ffprobe install detected'
    );
    const source = await copyAsset('sample-multitrack.mkv');
    await dropFile(
      window.getByText('Drop a video here to start working'),
      source
    );
    await expect(streamRow(window, 5)).toContainText('English (forced)');
    const order = () =>
      window
        .locator('[data-stream-index]')
        .evaluateAll((rows) =>
          rows.map((row) => row.getAttribute('data-stream-index'))
        );
    const original = await order();
    await window.getByRole('button', { name: 'Organize', exact: true }).click();
    await expect(window.getByText('2 jobs pending')).toBeVisible();
    const organized = await order();
    expect(organized).not.toEqual(original);
    await window.keyboard.press('ControlOrMeta+Z');
    await expect.poll(order).toEqual(original);
    await expect(window.getByText('2 jobs pending')).toHaveCount(0);
    await window.keyboard.press('ControlOrMeta+Shift+Z');
    await expect.poll(order).toEqual(organized);
    await expect(window.getByText('2 jobs pending')).toBeVisible();
  } finally {
    await closeAppDiscardingEdits(app);
  }
});

test('stream drags coalesce and preserve mixed stream positions in the edited copy', async () => {
  const app = await electron.launch({
    args: launchArgs(await createUserDataDir()),
  });
  try {
    const window = await app.firstWindow();
    await window.setViewportSize({ width: 1280, height: 800 });
    const status = await readFfmpegStatus(window);
    const ffmpeg = status.ffmpeg.path;
    const ffprobe = status.ffprobe.path;
    test.skip(
      !ffmpeg || !ffprobe,
      'no ffmpeg/ffprobe install detected on this machine'
    );
    if (!ffmpeg || !ffprobe) return;

    const source = path.join(await createTempDir('jobs'), 'mixed.mkv');
    const exec = promisify(execFile);
    await exec(ffmpeg, [
      '-i',
      assetPath('sample-multitrack.mkv'),
      '-map',
      '0:0',
      '-map',
      '0:3',
      '-map',
      '0:1',
      '-map',
      '0:4',
      '-map',
      '0:5',
      '-c',
      'copy',
      source,
    ]);
    await dropFile(
      window.getByText('Drop a video here to start working'),
      source
    );

    const grip = (index: number) =>
      window.getByRole('button', { name: `Reorder subtitle stream ${index}` });
    const order = () =>
      window
        .locator('[data-stream-index]')
        .evaluateAll((rows) =>
          rows.map((row) => row.getAttribute('data-stream-index'))
        );
    const dragTo = async (from: number, to: number) => {
      await streamRow(window, from).hover();
      await grip(from).dragTo(streamRow(window, to));
    };
    await dragTo(3, 2);
    await expect.poll(order).toEqual(['0', '1', '2', '3', '4']);

    const sourceRow = streamRow(window, 3);
    const number = sourceRow.getByText('#3', { exact: true });
    await window.getByText('Streams', { exact: true }).first().hover();
    await expect(number).toHaveCSS('opacity', '1');
    await sourceRow.hover();
    await expect(number).toHaveCSS('opacity', '0');

    const destination = streamRow(window, 1);
    const bounds = await destination.boundingBox();
    if (!bounds) throw new Error('The destination row must be visible');
    const dataTransfer = await window.evaluateHandle(() => {
      const { DataTransfer } = globalThis as unknown as {
        DataTransfer: new () => object;
      };
      return new DataTransfer();
    });
    await grip(3).dispatchEvent('dragstart', { dataTransfer });
    const dragEvent = { dataTransfer, clientY: bounds.y + bounds.height / 2 };
    await destination.dispatchEvent('dragenter', dragEvent);
    await destination.dispatchEvent('dragover', dragEvent);
    await expect
      .poll(async () => (await sourceRow.boundingBox())?.y)
      .toBe(bounds.y);
    await expect.poll(order).toEqual(['0', '1', '2', '3', '4']);
    await grip(3).dispatchEvent('dragend', { dataTransfer });
    await expect
      .poll(async () => (await sourceRow.boundingBox())?.y)
      .toBeGreaterThan(bounds.y);

    await dragTo(3, 1);
    await expect.poll(order).toEqual(['0', '3', '2', '1', '4']);
    await dragTo(4, 3);
    await expect.poll(order).toEqual(['0', '4', '2', '3', '1']);

    await streamRow(window, 4).click();
    await streamRow(window, 1).click({ modifiers: ['Control'] });
    await dragTo(1, 3);
    await expect.poll(order).toEqual(['0', '4', '2', '1', '3']);
    await window.keyboard.press('ControlOrMeta+Z');
    await expect.poll(order).toEqual(['0', '1', '2', '3', '4']);
    await window.keyboard.press('ControlOrMeta+Shift+Z');
    await expect.poll(order).toEqual(['0', '4', '2', '1', '3']);

    const directory = path.dirname(source);
    const firstAddition = path.join(directory, 'first.srt');
    const secondAddition = path.join(directory, 'second.srt');
    await writeFile(firstAddition, ADDED_SRT);
    await writeFile(secondAddition, ADDED_SRT.replace('Bonjour.', 'Salut.'));
    const preview = window.getByRole('heading', { name: 'Preview' });
    await dropFile(preview, firstAddition);
    await expect(streamRow(window, 5)).toContainText('first.srt');
    await dropFile(preview, secondAddition);
    await expect(streamRow(window, 6)).toContainText('second.srt');
    await window.keyboard.press('ControlOrMeta+Z');
    await expect(streamRow(window, 6)).toHaveCount(0);
    await expect.poll(order).toEqual(['0', '4', '2', '1', '3', '5']);
    await window.keyboard.press('ControlOrMeta+Shift+Z');
    await expect(streamRow(window, 6)).toContainText('second.srt');

    await grip(6).press('ArrowUp');
    await expect.poll(order).toEqual(['0', '4', '2', '1', '3', '6', '5']);
    await dragTo(5, 4);
    await expect.poll(order).toEqual(['0', '5', '2', '4', '1', '3', '6']);

    await window
      .locator('label')
      .filter({ hasText: /^Subtitle/ })
      .getByRole('button')
      .click();
    const options = window.getByRole('option');
    await expect(options).toHaveText([
      'none',
      /#5 .*first\.srt/,
      /#4 /,
      /#1 /,
      /#3 /,
      /#6 .*second\.srt/,
    ]);
    await window.keyboard.press('Escape');

    await window
      .getByRole('navigation', { name: 'Screens' })
      .getByRole('button', { name: 'Jobs' })
      .click();
    const title = 'Reorder streams → mixed.edited.mkv';
    const card = runCard(window, title);
    await expect(jobRow(card, title)).toHaveCount(1);
    await window.keyboard.press('ControlOrMeta+Enter');
    await expect(card.getByText('done', { exact: true })).toBeVisible();

    const result = await exec(ffprobe, [
      '-v',
      'error',
      '-show_entries',
      'stream=codec_type:stream_tags=title',
      '-of',
      'json',
      path.join(path.dirname(source), 'mixed.edited.mkv'),
    ]);
    const streams = JSON.parse(result.stdout).streams as {
      codec_type: string;
      tags?: { title?: string };
    }[];
    expect(
      streams.map((stream) => [stream.codec_type, stream.tags?.title])
    ).toEqual([
      ['video', undefined],
      ['subtitle', undefined],
      ['audio', 'English'],
      ['subtitle', 'English (forced)'],
      ['subtitle', 'English'],
      ['subtitle', 'Japanese'],
      ['subtitle', undefined],
    ]);
    const edited = path.join(directory, 'mixed.edited.mkv');
    const addedCues = await Promise.all(
      [1, 6].map((index) =>
        exec(ffmpeg, [
          '-v',
          'error',
          '-i',
          edited,
          '-map',
          `0:${index}`,
          '-f',
          'srt',
          'pipe:1',
        ])
      )
    );
    expect(addedCues[0]?.stdout).toContain('Bonjour.');
    expect(addedCues[1]?.stdout).toContain('Salut.');
  } finally {
    await closeAppDiscardingEdits(app);
  }
});
