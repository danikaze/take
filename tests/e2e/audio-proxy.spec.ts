import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { promisify } from 'node:util';

import { _electron as electron, expect, test } from '@playwright/test';
import type { ElectronApplication, Page } from '@playwright/test';

import { isFfmpegReady } from '@shared/api';
import type { AppApi, AppBridge, AppSettings, FfmpegStatus } from '@shared/api';

import { closeAppDiscardingEdits, stubOpenDialog } from './dialogs';
import { dropAsset } from './drop';
import { createUserDataDir, launchArgs } from './launch';
import { createTempDir } from './temp-dir';

/** The asset: track #1 is AC-3 (default, eng), track #2 AAC (jpn). */
const ASSET = 'sample-mixed-audio.mkv';

test('syncs the Timeline waveform normalization toggle with Settings', async () => {
  const { app, window } = await launch({ defaultLayout: 'all' });
  const nav = window.getByRole('navigation', { name: 'Screens' });
  const toggle = window.getByRole('button', { name: 'Normalize waveform' });
  const setting = window.getByRole('checkbox', { name: 'Normalize waveform' });
  const wave = window.locator('svg path.fill-wave');

  try {
    await dropAsset(dropZone(window), ASSET);
    await expect(wave).toBeVisible();
    await expect(window.getByText('reading waveform…')).toHaveCount(0);
    const normalized = await wave.getAttribute('d');
    assert(normalized);
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await expect(wave).not.toHaveAttribute('d', normalized);

    await nav.getByRole('button', { name: 'Settings' }).click();
    await expect(setting).not.toBeChecked();
    await setting.click();
    await nav.getByRole('button', { name: 'Workspace' }).click();
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await expect(wave).toHaveAttribute('d', normalized);
  } finally {
    await closeAppDiscardingEdits(app);
  }
});

test('shows and plays staged audio before remuxing', async () => {
  const { app, window } = await launch({ defaultLayout: 'all' });
  const { ffmpeg } = await readFfmpegStatus(window);
  assert(ffmpeg.path);
  const audioPath = join(
    await createTempDir('external-audio'),
    'commentary.wav'
  );
  await promisify(execFile)(ffmpeg.path, [
    '-f',
    'lavfi',
    '-i',
    'sine=frequency=850:duration=2',
    audioPath,
  ]);
  await dropAsset(dropZone(window), 'sample-multitrack.mkv');
  const wave = window.locator('svg path.fill-wave');
  await expect(wave).toBeVisible();
  const embeddedWave = await wave.getAttribute('d');
  await stubOpenDialog(app, audioPath);
  await window.getByRole('button', { name: 'Add', exact: true }).click();
  const audioSelect = window.getByRole('button', {
    name: 'Audio',
    exact: true,
  });
  await expect(
    window.getByText('commentary.wav', { exact: true })
  ).toBeVisible();
  await audioSelect.click();
  await window.getByRole('option', { name: /commentary\.wav/ }).click();
  await expect(wave).toBeVisible();
  await expect(wave).not.toHaveAttribute('d', embeddedWave ?? '');
  await expect(audioSelect).toHaveText(/commentary\.wav/);

  const audio = window.locator('audio');
  await expect(audio).toHaveAttribute('src', /^take-media:\/\/proxy\//);
  await expect
    .poll(() => mediaProperty(window, 'audio', 'duration'))
    .toBeCloseTo(2, 1);
  expect(await mediaProperty(window, 'video', 'muted')).toBe(true);
  await window.getByRole('button', { name: 'Play' }).click();
  await expect
    .poll(() => mediaProperty(window, 'audio', 'currentTime'))
    .toBeGreaterThan(0.5);
  const audioTime = Number(await mediaProperty(window, 'audio', 'currentTime'));
  const videoTime = Number(await mediaProperty(window, 'video', 'currentTime'));
  expect(Math.abs(audioTime - videoTime)).toBeLessThan(0.4);
  await window.getByRole('button', { name: 'Pause' }).click();
  await expect.poll(() => mediaProperty(window, 'audio', 'paused')).toBe(true);

  const nav = window.getByRole('navigation', { name: 'Screens' });
  await nav.getByRole('button', { name: 'Jobs' }).click();
  await window.getByRole('button', { name: 'Discard', exact: true }).click();
  await nav.getByRole('button', { name: 'Workspace' }).click();
  await expect(audioSelect).toHaveText(/#1 aac/);
  await expect(audio).toHaveCount(0);
  await expect.poll(() => mediaProperty(window, 'video', 'muted')).toBe(false);
  await closeAppDiscardingEdits(app);
});

/** The empty state's drop zone (see `video-playback.spec.ts`). */
const dropZone = (window: Page) =>
  window.getByText('Drop a video here to start working');

/** The Preview panel's card (the innermost section holding its heading). */
const previewPanel = (window: Page) =>
  window
    .locator('section', {
      has: window.getByRole('heading', { name: 'Preview' }),
    })
    .last();

/** Main's binary resolution, through the bridge. */
function readFfmpegStatus(window: Page): Promise<FfmpegStatus> {
  return window.evaluate(() => {
    const { appApi } = globalThis as unknown as { appApi: AppApi };
    return appApi.ffmpeg.getStatus();
  });
}

/** Launches the app on a fresh user-data dir, skipping without ffmpeg. */
async function launch(
  seed?: Partial<AppSettings>
): Promise<{ app: ElectronApplication; window: Page }> {
  const app = await electron.launch({
    args: launchArgs(await createUserDataDir(seed)),
  });
  const window = await app.firstWindow();
  await window.setViewportSize({ width: 1280, height: 800 });
  test.skip(
    !isFfmpegReady(await readFfmpegStatus(window)),
    'no ffmpeg/ffprobe install detected on this machine'
  );
  return { app, window };
}

/** One numeric property of the page's media element(s) of a kind. */
const mediaProperty = (
  window: Page,
  selector: 'video' | 'audio',
  property: 'currentTime' | 'duration' | 'muted' | 'paused'
) =>
  window
    .locator(selector)
    .evaluate(
      (node, key) => (node as unknown as Record<string, unknown>)[key],
      property
    );

/**
 * The Preview's audio proxy (AGENTS.md roadmap 5.6, the audio proxy
 * slice): Chromium can't decode AC-3 — it leaves the track out of the
 * `<video>` element's `audioTracks` and plays nothing — so the default AC-3
 * track is converted by ffmpeg into a proxy that a hidden `<audio>` element
 * plays in step with the muted video, while the AAC track plays in the
 * element itself.
 */
test('plays an AC-3 track through an audio proxy, an AAC one in the element', async () => {
  const { app, window } = await launch();
  const conversion = await window.evaluateHandle(() => {
    const { appApi } = globalThis as unknown as { appApi: AppBridge };
    const completion = new Promise<number>((resolve) => {
      let peakBytes = 0;
      const stopWaveform = appApi.events.on('media.waveformBatch', (batch) => {
        peakBytes += batch.peaks.byteLength;
      });
      const stopLog = appApi.events.on('logs.added', (entry) => {
        if (!entry.message.startsWith('Converted audio stream #1 ')) return;
        stopWaveform();
        stopLog();
        resolve(peakBytes);
      });
    });
    return { completion };
  });
  await dropAsset(dropZone(window), ASSET);

  // The default AC-3 track converts, then its proxy is what plays.
  const audio = window.locator('audio');
  await expect(audio).toHaveAttribute('src', /^take-media:\/\/proxy\//);
  const peakBytes = await conversion.evaluate(({ completion }) => completion);
  expect(peakBytes).toBeGreaterThan(0);
  await conversion.dispose();
  await expect(
    previewPanel(window).getByText(/Converting the .* audio/)
  ).toHaveCount(0);
  expect(await mediaProperty(window, 'video', 'muted')).toBe(true);
  // Served and decodable: the proxy reports the clip's six seconds.
  await expect
    .poll(() => mediaProperty(window, 'audio', 'duration'))
    .toBeGreaterThan(5.5);
  await window.getByRole('button', { name: 'Mute', exact: true }).click();
  await expect.poll(() => mediaProperty(window, 'audio', 'muted')).toBe(true);
  await window.getByRole('button', { name: 'Unmute', exact: true }).click();
  await expect.poll(() => mediaProperty(window, 'audio', 'muted')).toBe(false);
  expect(await mediaProperty(window, 'video', 'muted')).toBe(true);
  // Chromium lists only the track it can decode.
  const readTracks = () =>
    window.locator('video').evaluate((node) => {
      const element = node as unknown as {
        audioTracks?: ArrayLike<{ language: string; enabled: boolean }>;
      };
      return Array.from(element.audioTracks ?? []).map(
        (track) => `${track.language}:${track.enabled}`
      );
    });
  await expect.poll(readTracks).toHaveLength(1);

  // Playing plays the proxy, in step with the video.
  await window.getByRole('button', { name: 'Play' }).click();
  await expect
    .poll(() => mediaProperty(window, 'audio', 'currentTime'))
    .toBeGreaterThan(0.5);
  expect(await mediaProperty(window, 'audio', 'paused')).toBe(false);
  const [audioTime, videoTime] = [
    (await mediaProperty(window, 'audio', 'currentTime')) as number,
    (await mediaProperty(window, 'video', 'currentTime')) as number,
  ];
  expect(Math.abs(audioTime - videoTime)).toBeLessThan(0.4);
  await window.getByRole('button', { name: 'Pause' }).click();
  await expect.poll(() => mediaProperty(window, 'audio', 'paused')).toBe(true);

  // The AAC track plays in the element: no proxy, the video unmuted, its
  // one `audioTracks` entry enabled.
  const audioSelect = window.getByRole('button', {
    name: 'Audio',
    exact: true,
  });
  await expect(audioSelect).toHaveText(/#1 ac3/);
  await audioSelect.click();
  await window.getByRole('option', { name: /#2 aac/ }).click();
  await expect(audio).toHaveCount(0);
  expect(await mediaProperty(window, 'video', 'muted')).toBe(false);
  await expect.poll(readTracks).toEqual(['jpn:true']);

  // Back to the AC-3 track: its proxy is cached, so it plays at once.
  await audioSelect.click();
  await window.getByRole('option', { name: /#1 ac3/ }).click();
  await expect(audio).toHaveAttribute('src', /^take-media:\/\/proxy\//);
  expect(await mediaProperty(window, 'video', 'muted')).toBe(true);

  await app.close();
});

/**
 * With the "Convert unsupported audio" setting off, the AC-3 track stays
 * silent and the Preview says why, with the way to the setting; turning it
 * on there converts the track.
 */
test('says why an AC-3 track is silent while the conversion is off', async () => {
  const { app, window } = await launch({ convertPreviewAudio: false });
  await dropAsset(dropZone(window), ASSET);

  const preview = previewPanel(window);
  await expect(
    preview.getByText(/No audio: the preview can't play/)
  ).toBeVisible();
  await expect(window.locator('audio')).toHaveCount(0);

  // The note's way to the setting lands on Settings → Playback.
  await preview.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(window.getByRole('heading', { name: 'Settings' })).toBeVisible();
  const row = window
    .locator('div')
    .filter({ hasText: /^Convert unsupported audio/ })
    .filter({ has: window.getByRole('checkbox') })
    .last();
  await expect(row).toBeVisible();
  await row.getByRole('checkbox').click();

  const navRail = window.getByRole('navigation', { name: 'Screens' });
  await navRail.getByRole('button', { name: 'Workspace' }).click();
  await expect(window.locator('audio')).toHaveAttribute(
    'src',
    /^take-media:\/\/proxy\//
  );
  await expect(
    previewPanel(window).getByText(/No audio: the preview can't play/)
  ).toHaveCount(0);

  await app.close();
});
