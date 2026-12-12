import { copyFile, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { _electron as electron, expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import { mediaFileKey } from '@main/media-cache';
import { isFfmpegReady } from '@shared/api';
import type { AppApi, AppBridge, FfmpegStatus } from '@shared/api';
import { formatTimecode, parseTimecode } from '@shared/utils/format';

import { acceptQuitOnTeardown } from './dialogs';
import { assetPath, dropAsset } from './drop';
import { createUserDataDir, launchArgs } from './launch';

/** The empty state's drop zone (see `video-playback.spec.ts`). */
const dropZone = (window: Page) =>
  window.getByText('Drop a video here to start working');

/**
 * The Streams panel's card: the INNERMOST section holding its heading (the
 * workspace screen is a section around the panels too).
 */
const streamsPanel = (window: Page) =>
  window
    .locator('section', {
      has: window.getByRole('heading', { name: 'Streams' }),
    })
    .last();

/**
 * One panel row, found by its `#index` label (the label's parent is the
 * row; clicking it selects the row, which reveals its actions).
 */
const streamRow = (window: Page, index: number) =>
  window.locator(`[data-stream-index="${index}"]`);

/** Main's binary resolution, through the bridge. */
function readFfmpegStatus(window: Page): Promise<FfmpegStatus> {
  return window.evaluate(() => {
    const { appApi } = globalThis as unknown as { appApi: AppApi };
    return appApi.ffmpeg.getStatus();
  });
}

test('reuses cached probe details across launches and a media rename', async () => {
  const userData = await createUserDataDir({ startupMode: 'welcome' });
  const original = join(userData, 'original.mkv');
  const renamed = join(userData, 'renamed.mkv');
  await copyFile(assetPath('sample-multitrack.mkv'), original);
  const probe = (window: Page, path: string) =>
    window.evaluate(async (path) => {
      const { appApi } = globalThis as unknown as { appApi: AppApi };
      const opened = await appApi.media.open(path);
      if (!opened.ok) throw new Error(opened.error.message);
      return appApi.media.probe(opened.file.path);
    }, path);
  const first = await electron.launch({ args: launchArgs(userData) });
  try {
    const window = await first.firstWindow();
    await expect(dropZone(window)).toBeVisible();
    test.skip(
      !isFfmpegReady(await readFfmpegStatus(window)),
      'No ffprobe available'
    );
    expect(await probe(window, original)).toMatchObject({ ok: true });
  } finally {
    await first.close();
  }

  const key = (await mediaFileKey(original))!;
  const cachePath = join(
    userData,
    '.cache',
    'take-media',
    key,
    'media-info-v1.json'
  );
  const listing = JSON.parse(await readFile(cachePath, 'utf8')) as {
    streams: { tags?: Record<string, string> }[];
  };
  listing.streams[1]!.tags = {
    ...listing.streams[1]!.tags,
    title: 'Cached audio title',
  };
  await writeFile(cachePath, JSON.stringify(listing));
  await rename(original, renamed);

  const second = await electron.launch({ args: launchArgs(userData) });
  try {
    const window = await second.firstWindow();
    await expect(dropZone(window)).toBeVisible();
    const result = await probe(window, renamed);
    if (!result.ok) throw new Error(result.error.message);
    expect(result).toMatchObject({
      ok: true,
      info: { file: { path: renamed, name: 'renamed.mkv' } },
    });
    expect(result.info.streams[1]).toMatchObject({
      type: 'audio',
      title: 'Cached audio title',
      probeDetails: { tags: { title: 'Cached audio title' } },
    });
  } finally {
    await second.close();
  }
});

test('applies the stream size setting when opening dialogs and files', async () => {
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

    const nav = window.getByRole('navigation', { name: 'Screens' });
    const setting = window.getByRole('button', { name: 'Show stream size' });
    const setMode = async (label: string) => {
      await nav.getByRole('button', { name: 'Settings' }).click();
      await window.getByRole('searchbox').fill('Show stream size');
      await setting.click();
      await window.getByRole('option', { name: label, exact: true }).click();
      await nav.getByRole('button', { name: 'Workspace' }).click();
    };
    const subtitle = streamRow(window, 3);
    const info = window.getByRole('dialog', { name: 'Subtitle stream #3' });
    const openInfo = async () => {
      await subtitle.hover();
      await subtitle.getByRole('button', { name: 'Stream info' }).click();
      await expect(
        info.getByText('Language tag', { exact: true })
      ).toBeVisible();
    };

    await setMode('Never');
    await dropAsset(dropZone(window), 'sample-multitrack.mkv');
    await openInfo();
    await expect(info.getByText('Size', { exact: true })).toHaveCount(0);
    await window.keyboard.press('Escape');

    await setMode('On dialog open');
    await openInfo();
    await expect(info.getByText('48 B', { exact: true })).toBeVisible();
    await window.keyboard.press('Escape');
    await window.getByRole('button', { name: 'Close file' }).click();

    await setMode('Always');
    await dropAsset(dropZone(window), 'sample-h264.mp4');
    await expect
      .poll(() =>
        window.evaluate((path) => {
          const { appApi } = globalThis as unknown as { appApi: AppApi };
          return appApi.media.readStreamSize(path, 0, false);
        }, assetPath('sample-h264.mp4'))
      )
      .toBeGreaterThan(0);
  } finally {
    await app.close();
  }
});

/**
 * The media probe (roadmap 5.6): a dropped file's real streams, listed by
 * ffprobe through `media.probe` after `media.open`. Needs an ffprobe on the
 * machine, so it skips where none resolves; the multitrack asset carries two
 * audio tracks, three SRT tracks (one forced) and cover art, which arrive as
 * typed rows: codec (displayed through `formatCodec`), language, title, the
 * flag tags, and the attachment's file name.
 */
test("lists a dropped file's streams as ffprobe reports them", async () => {
  const app = await electron.launch({
    args: launchArgs(
      await createUserDataDir({
        timelineLayout: 'split',
        snapTimelineCues: false,
      })
    ),
  });
  const window = await app.firstWindow();
  await acceptQuitOnTeardown(app);
  await window.setViewportSize({ width: 1280, height: 800 });
  test.skip(
    !isFfmpegReady(await readFfmpegStatus(window)),
    'no ffmpeg/ffprobe install detected on this machine'
  );

  const firstWaveformBatch = await window.evaluateHandle(() => {
    const { appApi } = globalThis as unknown as { appApi: AppBridge };
    const firstBatch = { firstBucket: -1, bytes: 0 };
    const stop = appApi.events.on('media.waveformBatch', (batch) => {
      firstBatch.firstBucket = batch.firstBucket;
      firstBatch.bytes = batch.peaks.byteLength;
      stop();
    });
    return firstBatch;
  });
  await dropAsset(dropZone(window), 'sample-multitrack.mkv');
  const panel = streamsPanel(window);
  await expect(panel).toBeVisible();

  // The rows, once the probe answered: the raw `subrip` displays as `srt`.
  await expect(panel.getByText('h264', { exact: true })).toBeVisible();
  await expect(panel.getByText('aac', { exact: true })).toHaveCount(2);
  await expect(panel.getByText('srt', { exact: true })).toHaveCount(3);
  await expect(panel.getByText('jpn', { exact: true })).toHaveCount(2);
  const languageFlag = (index: number, code: string) =>
    streamRow(window, index)
      .getByText(code, { exact: true })
      .locator('..')
      .locator('svg');
  await expect(languageFlag(4, 'jpn')).toBeVisible();
  const englishFlags = languageFlag(3, 'eng');
  await expect(englishFlags).toHaveCount(2);
  await expect(englishFlags.first()).toHaveAttribute('data-country', 'GB');
  await expect(englishFlags.last()).toHaveAttribute('data-country', 'US');
  await expect(englishFlags.last()).toHaveCSS(
    'clip-path',
    'polygon(0px 0px, 100% 0px, 0px 100%)'
  );
  await expect(panel.getByText('English (forced)')).toBeVisible();
  await expect(panel.getByText('forced', { exact: true })).toBeVisible();
  await expect(panel.getByText('default', { exact: true })).toHaveCount(3);
  await expect(panel.getByText('cover.png')).toBeVisible();
  await expect(panel.getByText('read-only', { exact: true })).toBeVisible();

  await streamRow(window, 3).hover();
  await streamRow(window, 3)
    .getByRole('button', { name: 'Stream info' })
    .click();
  const info = window.getByRole('dialog', { name: 'Subtitle stream #3' });
  await expect(info.getByText('48 B', { exact: true })).toHaveCount(0);
  await info.getByRole('button', { name: 'Calculate size' }).click();
  await expect(info.getByText('48 B', { exact: true })).toBeVisible();
  await window.keyboard.press('Escape');
  await expect(info).toBeHidden();

  const coverRow = streamRow(window, 6);
  await coverRow.hover();
  await coverRow.getByRole('button', { name: 'Stream info' }).click();
  const coverInfo = window.getByRole('dialog', {
    name: 'Attachment stream #6',
  });
  await expect(coverInfo.getByText('103 B', { exact: true })).toBeVisible();
  await window.keyboard.press('Escape');
  await expect(coverInfo).toBeHidden();

  const filter = (name: string) =>
    panel.getByRole('button', { name: `Filter streams: ${name}` });
  await expect(filter('All')).toHaveText('All');
  const allFilterButton = (await filter('All').boundingBox())!;
  await filter('All').click();
  await expect(
    window.getByRole('option', { name: 'Video streams' })
  ).toBeVisible();
  await expect(
    window.getByRole('option', { name: 'Subtitle streams' })
  ).toBeVisible();
  await window.getByRole('option', { name: 'Audio streams' }).click();
  await expect(filter('Audio streams').locator('svg')).toHaveCount(2);
  const audioFilterButton = (await filter('Audio streams').boundingBox())!;
  const audioFilterIcon = (await filter('Audio streams')
    .locator('svg')
    .first()
    .boundingBox())!;
  expect(audioFilterButton.height).toBe(allFilterButton.height);
  expect(audioFilterIcon.y + audioFilterIcon.height / 2).toBeCloseTo(
    audioFilterButton.y + audioFilterButton.height / 2
  );
  await expect(filter('Audio streams').getByText('Audio streams')).toHaveClass(
    'sr-only'
  );
  await expect(panel.getByText('aac', { exact: true })).toHaveCount(2);
  await expect(panel.getByText('srt', { exact: true })).toHaveCount(0);
  await filter('Audio streams').click();
  await window.getByRole('option', { name: 'All', exact: true }).click();

  const subtitleSelect = window.getByRole('button', {
    name: 'Subtitle',
    exact: true,
  });
  await subtitleSelect.click();
  const japaneseOption = window.getByRole('option', { name: /#4 .*jpn/ });
  await expect(japaneseOption.locator('svg[data-country="JP"]')).toBeVisible();
  await expect(
    window.getByRole('option', { name: 'none', exact: true }).locator('svg')
  ).toHaveCount(0);
  await window.getByRole('option', { name: 'none', exact: true }).click();
  await expect(panel.getByText('srt', { exact: true })).toHaveCount(3);

  // Nothing was left in the loading state, and no failure copy shows.
  await expect(panel.getByText('Analyzing streams…')).toHaveCount(0);

  // The file chip gained the container and duration ffprobe reported (the
  // details line joins them: `mkv · 0:06 · 80 KB`).
  const topBar = window.getByRole('banner');
  const fileDetails = topBar.getByText(/^mkv · 0:06 · /);
  await expect(fileDetails).toBeVisible();
  const detailsBox = (await fileDetails.boundingBox())!;
  for (const item of [
    topBar.getByText('sample-multitrack.mkv', { exact: true }),
    topBar.getByRole('button', { name: 'Close file' }),
  ]) {
    const box = (await item.boundingBox())!;
    expect(box.y + box.height / 2).toBeCloseTo(
      detailsBox.y + detailsBox.height / 2,
      1
    );
  }

  // The cue reads followed the probe: the English track shows its count,
  // and selecting it targets the editor at its cues — displayed formatted
  // (the italic cue renders as <em>) while the editor strip shows the raw
  // tags for editing.
  await expect(streamRow(window, 3).getByText('3 cues')).toBeVisible();
  await streamRow(window, 3).click();
  const subtitles = window
    .locator('section', {
      has: window.getByRole('heading', { name: 'Subtitles' }),
    })
    .last();
  await expect(subtitles.getByText('Where are we?')).toBeVisible();
  await expect(subtitles.locator('em', { hasText: 'Run!' })).toBeVisible();
  await expect(subtitles.getByText('<i>Run!</i>')).toHaveCount(0);
  await subtitles.getByRole('cell', { name: 'Run!' }).click();
  await expect(subtitles.locator('textarea')).toHaveValue('<i>Run!</i>');
  await expect(subtitles.getByRole('columnheader', { name: 'Text' })).toHaveCSS(
    'user-select',
    'none'
  );
  await expect(subtitles.getByRole('cell', { name: 'Run!' })).toHaveCSS(
    'user-select',
    'text'
  );
  await expect(subtitles.locator('textarea')).toHaveCSS('user-select', 'text');

  // The timeline spans the FILE (6 s), not a fixed 60-second window: the
  // ruler ends at 0:06, and Zoom out has nothing wider to show.
  const timeline = window
    .locator('section', {
      has: window.getByRole('heading', { name: 'Timeline' }),
    })
    .last();
  await expect(timeline.getByText('00:00:06.000')).toBeVisible();
  await expect(timeline.getByText('00:00:10.000')).toHaveCount(0);
  await expect(timeline.getByRole('button', { name: '−' })).toBeDisabled();
  const center = timeline.getByRole('button', { name: 'Center', exact: true });
  await expect(center).toHaveAttribute('aria-pressed', 'true');
  await timeline.getByText('00:00:06.000').locator('..').hover();
  await window.mouse.wheel(0, 180);
  await expect(center).toHaveAttribute('aria-pressed', 'true');

  await streamRow(window, 4).click();
  const firstCue = timeline.getByRole('button', { name: 'Where are we?' });
  const secondCue = timeline.getByRole('button', { name: 'ここはどこだ？' });
  await expect(firstCue).toHaveCount(0);
  await expect(subtitles.getByText('ここはどこだ？')).toBeVisible();
  await streamRow(window, 3).click();
  const extractSelected = panel.getByRole('button', {
    name: 'Extract selected streams',
  });
  await expect(extractSelected).toHaveCount(0);
  await streamRow(window, 4).click({ modifiers: ['Control'] });
  await expect(extractSelected).toBeEnabled();
  await expect(firstCue).toBeVisible();
  await expect(secondCue).toBeVisible();
  await expect(firstCue).toHaveAttribute('tabindex', '-1');
  await expect(secondCue).toHaveAttribute('tabindex', '-1');
  await expect(firstCue).toHaveCSS('border-top-width', '1px');
  await expect(secondCue).toHaveCSS('border-top-width', '1px');
  await expect(firstCue).toHaveClass(/\bbg-accent-soft\b/);
  await expect(secondCue).toHaveClass(/\bbg-secondary-track-soft\b/);
  const secondaryRow = streamRow(window, 4);
  const secondaryBackground = await secondCue.evaluate((node) => {
    const browser = globalThis as unknown as {
      getComputedStyle: (element: unknown) => { backgroundColor: string };
    };
    return browser.getComputedStyle(node).backgroundColor;
  });
  await expect(secondaryRow).toHaveCSS('background-color', secondaryBackground);
  const firstBlock = (await firstCue.boundingBox())!;
  const secondBlock = (await secondCue.boundingBox())!;
  expect(secondBlock.y - (firstBlock.y + firstBlock.height)).toBe(4);
  await expect(subtitles.getByText('ここはどこだ？')).toHaveCount(0);

  const seekBar = window.getByRole('slider', { name: 'Seek' });
  const beforeClick = (await seekBar.getAttribute('aria-valuenow'))!;
  await secondCue.hover();
  await window.mouse.down();
  await expect(seekBar).toHaveAttribute('aria-valuenow', beforeClick);
  await window.mouse.up();
  await expect(seekBar).not.toHaveAttribute('aria-valuenow', beforeClick);
  const cueText = subtitles.locator('textarea');
  await expect(cueText).toHaveValue('ここはどこだ？');
  await expect(secondCue).toHaveClass(/\bbg-secondary-track(?:\s|$)/);
  await expect(subtitles.getByText('Where are we?')).toHaveCount(0);
  await cueText.fill('Edited lower cue');
  await expect(
    timeline.getByRole('button', { name: 'Edited lower cue' })
  ).toBeVisible();
  await cueText.fill('ここはどこだ？');
  await window.mouse.click(secondBlock.x, secondBlock.y - 2);
  await expect(cueText).toHaveCount(0);
  await expect(subtitles.getByText('ここはどこだ？')).toBeVisible();
  await expect(secondCue).not.toHaveClass(/\bbg-secondary-track(?:\s|$)/);
  await secondCue.click({ modifiers: ['Shift'] });
  await expect(secondCue).toHaveAttribute('aria-pressed', 'true');
  await expect(cueText).toHaveValue('ここはどこだ？');
  await firstCue.click();
  await expect(cueText).toHaveValue('Where are we?');
  await expect(secondCue).toBeVisible();

  const dragSecondCue = async (
    part: 'body' | 'start' | 'end',
    dx = 24,
    whileDragging?: () => Promise<void>
  ) => {
    const playhead = (await seekBar.getAttribute('aria-valuenow'))!;
    const target =
      part === 'body'
        ? secondCue
        : secondCue.locator(`[data-drag-mode="${part}"]`);
    const { x, y, width, height } = (await target.boundingBox())!;
    await window.mouse.move(x + width / 2, y + height / 2);
    await window.mouse.down();
    await window.mouse.move(x + width / 2 + dx, y + height / 2, { steps: 8 });
    await whileDragging?.();
    await expect(seekBar).toHaveAttribute('aria-valuenow', playhead);
    await window.mouse.up();
    await expect(seekBar).toHaveAttribute('aria-valuenow', playhead);
    return (await secondCue.boundingBox())!;
  };

  const neighbor = timeline.getByRole('button', { name: '静かに。誰か来る。' });
  const neighborBefore = (await neighbor.boundingBox())!;
  const movedAlone = await dragSecondCue('body');
  expect(movedAlone.x).toBeGreaterThan(secondBlock.x);
  expect(await neighbor.boundingBox()).toEqual(neighborBefore);
  await window.keyboard.press('ControlOrMeta+Z');
  await expect.poll(() => secondCue.boundingBox()).toEqual(secondBlock);
  const cancelledBeforeRedo = await dragSecondCue('body', 24, async () => {
    await expect.poll(() => secondCue.boundingBox()).not.toEqual(secondBlock);
    await window.keyboard.press('Escape');
  });
  expect(cancelledBeforeRedo).toEqual(secondBlock);
  await window.keyboard.press('ControlOrMeta+Shift+Z');
  await expect.poll(() => secondCue.boundingBox()).toEqual(movedAlone);

  await neighbor.click();
  await secondCue.click({ modifiers: ['Control'] });
  await expect(neighbor).toHaveAttribute('aria-pressed', 'true');
  await expect(secondCue).toHaveAttribute('aria-pressed', 'true');
  const beforeRulerClick = (await seekBar.getAttribute('aria-valuenow'))!;
  await timeline.getByText('00:00:04.000', { exact: true }).click();
  await expect(seekBar).not.toHaveAttribute('aria-valuenow', beforeRulerClick);
  await expect(neighbor).toHaveAttribute('aria-pressed', 'true');
  await expect(secondCue).toHaveAttribute('aria-pressed', 'true');
  const cancelledMove = await dragSecondCue('body', 24, async () => {
    await expect.poll(() => neighbor.boundingBox()).not.toEqual(neighborBefore);
    await window.keyboard.press('Escape');
    await expect.poll(() => neighbor.boundingBox()).toEqual(neighborBefore);
    await window.mouse.move(
      movedAlone.x + movedAlone.width / 2 + 48,
      movedAlone.y + movedAlone.height / 2
    );
    expect(await neighbor.boundingBox()).toEqual(neighborBefore);
  });
  expect(cancelledMove).toEqual(movedAlone);
  const moved = await dragSecondCue('body');
  const neighborMoved = (await neighbor.boundingBox())!;
  expect(moved.x).toBeGreaterThan(movedAlone.x);
  expect(moved.x - movedAlone.x).toBeCloseTo(
    neighborMoved.x - neighborBefore.x,
    0
  );
  expect(moved.width).toBeCloseTo(secondBlock.width, 0);
  await window.keyboard.press('ControlOrMeta+Z');
  await expect.poll(() => secondCue.boundingBox()).toEqual(movedAlone);
  await expect.poll(() => neighbor.boundingBox()).toEqual(neighborBefore);
  await window.keyboard.press('ControlOrMeta+Shift+Z');
  await expect.poll(() => secondCue.boundingBox()).toEqual(moved);
  await expect.poll(() => neighbor.boundingBox()).toEqual(neighborMoved);
  const cancelledTrim = await dragSecondCue('start', 24, async () => {
    await expect.poll(() => secondCue.boundingBox()).not.toEqual(moved);
    await window.keyboard.press('Escape');
  });
  expect(cancelledTrim).toEqual(moved);
  const trimmed = await dragSecondCue('start');
  expect(trimmed.x).toBeGreaterThan(moved.x);
  expect(trimmed.x + trimmed.width).toBeCloseTo(moved.x + moved.width, 0);
  const extended = await dragSecondCue('end');
  expect(extended.x).toBeCloseTo(trimmed.x, 0);
  expect(extended.width).toBeGreaterThan(trimmed.width);
  expect(await neighbor.boundingBox()).toEqual(neighborMoved);
  expect(await firstCue.boundingBox()).toEqual(firstBlock);
  await expect(cueText).toHaveValue('静かに。誰か来る。');

  await firstCue.focus();
  await expect(firstCue).toHaveCSS('outline-style', 'none');
  await window.keyboard.press('Space');
  await expect(
    window.getByRole('button', { name: 'Pause', exact: true })
  ).toBeVisible();
  await window.keyboard.press('Space');
  await expect(
    window.getByRole('button', { name: 'Play', exact: true })
  ).toBeVisible();
  await expect(firstCue).toHaveAttribute('aria-pressed', 'false');

  const snapCues = timeline.getByRole('button', { name: 'Snap cues' });
  await expect(snapCues).toHaveAttribute('aria-pressed', 'false');
  await window.keyboard.press('g');
  await expect(snapCues).toHaveAttribute('aria-pressed', 'true');
  await snapCues.click();
  await window.keyboard.press('Shift');
  await expect(snapCues).toHaveAttribute('aria-pressed', 'false');
  await neighbor.click();
  const neighborStart = parseTimecode(
    await subtitles.getByLabel('Start', { exact: true }).inputValue()
  )!;
  await expect(seekBar).toHaveAttribute('aria-valuenow', String(neighborStart));
  const cueEnd = subtitles.getByLabel('End', { exact: true });
  const snappedEnd = formatTimecode(neighborStart - 1);
  const nearNeighbor = neighborMoved.x - extended.x - extended.width - 2;
  await dragSecondCue('body', nearNeighbor, async () => {
    await expect(cueEnd).not.toHaveValue(snappedEnd);
    await window.keyboard.down('Shift');
    await expect(cueEnd).toHaveValue(snappedEnd);
    await expect(snapCues).toHaveAttribute('aria-pressed', 'true');
    await window.keyboard.up('Shift');
    await expect(cueEnd).not.toHaveValue(snappedEnd);
    await expect(snapCues).toHaveAttribute('aria-pressed', 'false');
    await window.keyboard.down('Shift');
    await expect(snapCues).toHaveAttribute('aria-pressed', 'true');
  });
  await expect(snapCues).toHaveAttribute('aria-pressed', 'false');
  await window.keyboard.up('Shift');
  await window.keyboard.press('g');
  await expect(snapCues).toHaveAttribute('aria-pressed', 'true');
  const snapped = (await secondCue.boundingBox())!;
  await dragSecondCue(
    'body',
    neighborMoved.x - snapped.x - snapped.width - 6,
    async () => {
      await expect(cueEnd).toHaveValue(snappedEnd);
      await window.keyboard.down('Shift');
      await expect(cueEnd).not.toHaveValue(snappedEnd);
      await expect(snapCues).toHaveAttribute('aria-pressed', 'false');
      await window.keyboard.up('Shift');
      await expect(cueEnd).toHaveValue(snappedEnd);
      await expect(snapCues).toHaveAttribute('aria-pressed', 'true');
    }
  );
  await expect(cueEnd).toHaveValue(snappedEnd);

  const cueStart = subtitles.getByLabel('Start', { exact: true });
  const startBeforeResize = await cueStart.inputValue();
  const shortened = await dragSecondCue('end', -35);
  await expect(cueEnd).not.toHaveValue(snappedEnd);
  await dragSecondCue(
    'end',
    neighborMoved.x - shortened.x - shortened.width - 5
  );
  await expect(cueEnd).toHaveValue(snappedEnd);
  await expect(cueStart).toHaveValue(startBeforeResize);

  const primaryCueBox = (await firstCue.boundingBox())!;
  const secondaryCueBox = (await secondCue.boundingBox())!;
  const crossTrackResize =
    primaryCueBox.x +
    primaryCueBox.width -
    (secondaryCueBox.x + secondaryCueBox.width) +
    3;
  await dragSecondCue('end', crossTrackResize, async () => {
    await expect(cueEnd).toHaveValue('00:00:02.000');
    await expect(cueStart).toHaveValue(startBeforeResize);
    await window.keyboard.press('Escape');
  });
  await expect(cueEnd).toHaveValue(snappedEnd);

  const linkCueEdges = timeline.getByRole('button', { name: 'Link cue edges' });
  await linkCueEdges.click();
  await expect(linkCueEdges).toHaveAttribute('aria-pressed', 'true');
  const neighborRow = subtitles.getByRole('row', {
    name: /静かに。誰か来る。/,
  });
  await dragSecondCue('end', crossTrackResize, async () => {
    await expect(cueEnd).toHaveValue('00:00:02.000');
    await expect(
      neighborRow.getByRole('cell', { name: '00:00:02.001', exact: true })
    ).toBeVisible();
    await window.keyboard.press('Escape');
  });
  await expect(cueEnd).toHaveValue(snappedEnd);
  await linkCueEdges.click();

  await streamRow(window, 2).click({ modifiers: ['Control'] });
  await streamRow(window, 5).click({ modifiers: ['Control'] });
  await expect(timeline.getByText('[sign: EXIT]', { exact: true })).toHaveCount(
    0
  );
  await extractSelected.click();
  const nav = window.getByRole('navigation', { name: 'Screens' });
  await nav.getByRole('button', { name: 'Jobs' }).click();
  for (const index of [2, 3, 4, 5]) {
    await expect(
      window.getByText(new RegExp(`^Extract stream #${index} →`))
    ).toBeVisible();
  }
  await expect(
    window.getByText(/Extract stream #5 → sample-multitrack\.eng\.2\.srt/)
  ).toBeVisible();
  await nav.getByRole('button', { name: 'Workspace' }).click();
  await streamRow(window, 3).click({ modifiers: ['Control'] });
  await expect(firstCue).toHaveCount(0);
  await expect(secondaryRow).not.toHaveClass(/\bbg-secondary-track-soft\b/);
  await expect(secondCue).toHaveClass(/\bbg-accent(?:-soft)?(?:\s|$)/);
  await expect(
    timeline.getByText('[sign: EXIT]', { exact: true })
  ).toBeVisible();
  await expect(subtitles.getByText('ここはどこだ？')).toBeVisible();
  expect((await secondCue.boundingBox())!.width).toBeCloseTo(extended.width, 0);

  await expect(linkCueEdges).toHaveAttribute('aria-pressed', 'false');
  await snapCues.click();
  await expect(snapCues).toHaveAttribute('aria-pressed', 'false');
  await neighbor.click();
  await expect(seekBar).toHaveAttribute('aria-valuenow', String(neighborStart));
  const neighborEnd = await cueEnd.inputValue();
  await dragSecondCue('end', -35);
  const unlinkedEnd = parseTimecode(await cueEnd.inputValue())!;
  const gap = neighborStart - unlinkedEnd;
  expect(gap).toBeGreaterThan(100);
  expect(gap).toBeLessThan(1000);
  await window.keyboard.press('l');
  await expect(linkCueEdges).toHaveAttribute('aria-pressed', 'true');
  const neighborBeforeLink = (await neighbor.boundingBox())!;
  await dragSecondCue('end', -35, async () => {
    await expect
      .poll(() => neighbor.boundingBox())
      .not.toEqual(neighborBeforeLink);
    await window.mouse.down({ button: 'right' });
    await window.mouse.up({ button: 'right' });
    await expect.poll(() => neighbor.boundingBox()).toEqual(neighborBeforeLink);
    await expect(cueEnd).toHaveValue(formatTimecode(unlinkedEnd));
  });
  await dragSecondCue('end', -35);
  const newEnd = parseTimecode(await cueEnd.inputValue())!;
  expect(newEnd).toBeLessThan(unlinkedEnd);
  await expect(cueStart).toHaveValue(startBeforeResize);
  await neighbor.click();
  await expect(cueStart).toHaveValue(formatTimecode(newEnd + gap));
  await expect(cueEnd).toHaveValue(neighborEnd);
  await linkCueEdges.click();
  await expect(linkCueEdges).toHaveAttribute('aria-pressed', 'false');

  // The pre-selected audio track's waveform was decoded through ffmpeg
  // (`media.readWaveform`): the loading note is gone and the strip draws
  // bars from real peaks — the track is a 440 Hz beep 1 s on / 0.5 s off,
  // so the path holds both tall bars and minimum-height (silent) ones.
  const batch = await firstWaveformBatch.jsonValue();
  expect(batch.firstBucket).toBe(0);
  expect(batch.bytes).toBeGreaterThan(0);
  await firstWaveformBatch.dispose();
  await expect(timeline.getByText('reading waveform…')).toHaveCount(0);
  await expect(timeline.getByText('no waveform')).toHaveCount(0);
  const bars = await timeline.locator('svg.fill-wave path').getAttribute('d');
  expect(bars?.length ?? 0).toBeGreaterThan(5_000);
  expect(bars).toMatch(/v1\.00h/);
  expect(bars).toMatch(/v3\d\.\d\dh/);

  // Picking a track in the Preview's Audio select switches the track the
  // <video> element PLAYS: Chromium's `audioTracks` (on through the
  // AudioVideoTracks Blink feature main enables) keeps exactly the picked
  // one enabled, and playback still advances afterwards.
  const video = window.locator('video');
  const readTracks = () =>
    video.evaluate((node) => {
      const element = node as unknown as {
        audioTracks?: ArrayLike<{ language: string; enabled: boolean }>;
      };
      return Array.from(element.audioTracks ?? []).map(
        (track) => `${track.language}:${track.enabled}`
      );
    });
  await expect.poll(readTracks).toEqual(['eng:true', 'jpn:false']);
  // The select's accessible name comes from its wrapping label ("Audio");
  // its text is the current option (`#1 aac · eng mono`).
  const audioSelect = window.getByRole('button', {
    name: 'Audio',
    exact: true,
  });
  await expect(audioSelect).toHaveText(/#1 aac/);
  await audioSelect.click();
  const japaneseAudio = window.getByRole('option', { name: /#2 aac/ });
  await expect(japaneseAudio.locator('svg[data-country="JP"]')).toBeVisible();
  await japaneseAudio.click();
  await expect(audioSelect).toHaveText(/#2 aac/);
  await subtitleSelect.click();
  await window.getByRole('option', { name: /#4 .*jpn/ }).click();
  const previewHeader = window
    .getByRole('heading', { name: 'Preview' })
    .locator('..');
  await previewHeader.evaluate((header) =>
    header.setAttribute('style', 'width: 240px')
  );
  for (const label of [
    audioSelect.getByText(/#2 aac/),
    subtitleSelect.getByText(/#4 .*jpn/),
  ]) {
    await expect(label).toHaveCSS('text-overflow', 'ellipsis');
    expect(
      await label.evaluate((node) => node.scrollWidth > node.clientWidth)
    ).toBe(true);
  }
  const headerBox = (await previewHeader.boundingBox())!;
  const subtitleBox = (await subtitleSelect.boundingBox())!;
  expect(subtitleBox.x + subtitleBox.width).toBeLessThanOrEqual(
    headerBox.x + headerBox.width
  );
  await previewHeader.evaluate((header) => header.removeAttribute('style'));

  const waveformSelect = timeline.getByRole('button', { name: /waveform:/i });
  await expect(waveformSelect.locator('svg[data-country="JP"]')).toBeVisible();
  await expect.poll(readTracks).toEqual(['eng:false', 'jpn:true']);
  await window.getByRole('button', { name: 'Play' }).click();
  await expect
    .poll(() =>
      video.evaluate(
        (node) => (node as unknown as { currentTime: number }).currentTime
      )
    )
    .toBeGreaterThan(0.3);
  await window.getByRole('button', { name: 'Pause' }).click();

  // A second drop replaces the first: the rows are the new file's only.
  await dropAsset(
    window.getByRole('heading', { name: 'Streams' }),
    'sample-h264.mp4'
  );
  await window.getByRole('button', { name: 'Discard and open' }).click();
  await expect(panel.getByText('h264', { exact: true })).toBeVisible();
  await expect(panel.getByText('aac', { exact: true })).toHaveCount(1);
  await expect(panel.getByText('srt', { exact: true })).toHaveCount(0);

  await app.close();
});

/**
 * The degraded flow (roadmap 4.6): with unavailable binaries, Welcome
 * offers "Set up ffmpeg", and Settings shows the failed probes. Deterministic on ANY machine: the user-data dir is
 * seeded with binary paths that exist nowhere, so main resolves them as
 * configured-but-missing.
 */
test('offers binary setup and blocks opening media while the selected tools are unavailable', async () => {
  const app = await electron.launch({
    args: launchArgs(
      await createUserDataDir({
        ffmpegPath: '/nonexistent/take-e2e/ffmpeg',
        ffprobePath: '/nonexistent/take-e2e/ffprobe',
      })
    ),
  });
  const window = await app.firstWindow();
  await window.setViewportSize({ width: 1280, height: 800 });

  const installer = window.getByRole('dialog', { name: 'Set up FFmpeg' });
  const closeInstaller = installer.getByRole('button', { name: 'Close' });
  await expect(closeInstaller).toBeVisible();
  await closeInstaller.click();

  await expect(
    window.getByRole('button', { name: /not available · set up/ })
  ).toBeVisible();
  const welcome = window.getByRole('main');
  await expect(
    welcome.getByText('ffmpeg and ffprobe are unavailable.', { exact: true })
  ).toBeVisible();
  await expect(dropZone(window)).toHaveCount(0);
  await dropAsset(welcome, 'sample-h264.mp4');
  await expect(welcome.locator('video')).toHaveCount(0);
  await welcome.getByRole('button', { name: 'Set up ffmpeg' }).click();
  await expect(closeInstaller).toBeVisible();
  await closeInstaller.click();

  await expect(
    window.getByRole('button', { name: 'Open media…' })
  ).toBeDisabled();
  await window
    .getByRole('navigation', { name: 'Screens' })
    .getByRole('button', { name: 'Settings' })
    .click();
  await expect(window.getByRole('heading', { name: 'Settings' })).toBeVisible();
  await expect(
    window.getByRole('heading', { name: 'FFmpeg', exact: true })
  ).toBeVisible();
  await expect(
    window.getByText('/nonexistent/take-e2e/ffmpeg', { exact: true })
  ).toHaveCSS('user-select', 'text');
  await expect(window.getByText('file not found', { exact: true })).toHaveCount(
    2
  );

  await app.close();
});

/**
 * A bitmap subtitle stream can't be extracted yet: its row keeps the
 * extract action visible but DISABLED, and the tooltip says why (the demo
 * file carries a PGS stream for exactly this — dev-only, on any machine).
 */
test('explains why a bitmap subtitle cannot be extracted', async () => {
  const app = await electron.launch({
    args: launchArgs(await createUserDataDir()),
  });
  const window = await app.firstWindow();
  await window.setViewportSize({ width: 1280, height: 800 });

  await window.getByRole('button', { name: 'Load demo file' }).click();
  await expect(streamsPanel(window)).toBeVisible();
  const textRow = streamRow(window, 4);
  await textRow.click();
  const subtitles = window
    .locator('section', {
      has: window.getByRole('heading', { name: 'Subtitles' }),
    })
    .last();
  await expect(subtitles.getByRole('searchbox')).toBeVisible();

  // The demo's PGS stream is row #5; `hdmv_pgs_subtitle` displays as `pgs`.
  const bitmapRow = streamRow(window, 5);
  await expect(bitmapRow.getByText('pgs', { exact: true })).toBeVisible();
  await bitmapRow.click();
  const explanation = subtitles.getByText(
    "Bitmap subtitles can't be extracted yet."
  );
  await expect(explanation).toBeVisible();
  await expect(subtitles.getByRole('searchbox')).toHaveCount(0);
  await expect(subtitles.getByRole('table')).toHaveCount(0);
  await expect(subtitles.locator('textarea')).toHaveCount(0);
  const extract = bitmapRow.getByRole('button', { name: 'Extract to file' });
  await expect(extract).toBeDisabled();
  await extract.hover();
  await expect(window.getByRole('tooltip')).toHaveText(
    "Bitmap subtitles can't be extracted yet"
  );
  // A text subtitle's extract action stays enabled.
  await textRow.click();
  await expect(explanation).toHaveCount(0);
  await expect(subtitles.getByRole('searchbox')).toBeVisible();
  await expect(
    textRow.getByRole('button', { name: 'Extract to file' })
  ).toBeEnabled();

  await app.close();
});
